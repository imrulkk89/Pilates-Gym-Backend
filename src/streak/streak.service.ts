import { Injectable } from '@nestjs/common';
import { Prisma, UserStreak, UserStreakEventType } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { addDays, differenceInWeeks, startOfISOWeek, subDays } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { StreakResponseDto } from './dto/streak-response.dto';

/** Second int for `pg_advisory_xact_lock(hashtext(userId), …)` — advisory lock namespace so streak updates do not collide with other lock users. */
export const STREAK_ADVISORY_LOCK_NAMESPACE = 1_384_729_611;

@Injectable()
export class StreakService {
  constructor(private readonly prisma: PrismaService) {}

  async getStreakData(userId: string): Promise<StreakResponseDto> {
    const userStreak = await this.prisma.userStreak.findUnique({
      where: { user_id: userId },
    });

    if (!userStreak) {
      return {
        current_streak: 0,
        longest_streak: 0,
        streak_start_date: null,
        is_at_risk: false,
        state: 'empty',
        message: {
          title: 'No streak yet',
          subtitle: 'Attend a class to start your first streak.',
        },
      };
    }

    const current_streak = userStreak.current_streak;
    const longest_streak = userStreak.longest_streak;
    const is_at_risk = userStreak.is_at_risk;
    const state = this.deriveState(current_streak, longest_streak, is_at_risk);

    return {
      current_streak,
      longest_streak,
      streak_start_date: userStreak.streak_start_date?.toISOString() ?? null,
      is_at_risk,
      state,
      message: this.deriveMessage(current_streak, longest_streak, is_at_risk),
    };
  }

  async handleClassAttended(
    userId: string,
    studioTimezone: string,
  ): Promise<UserStreak> {
    const now = new Date();
    const currentWeekMonday = this.getWeekMonday(now, studioTimezone);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'SELECT pg_advisory_xact_lock(hashtext($1::text), $2)',
        userId,
        STREAK_ADVISORY_LOCK_NAMESPACE,
      );

      const existing = await tx.userStreak.findUnique({
        where: { user_id: userId },
      });

      if (!existing) {
        const created = await tx.userStreak.create({
          data: {
            user_id: userId,
            current_streak: 1,
            longest_streak: 1,
            streak_start_date: currentWeekMonday,
            last_attended_week: currentWeekMonday,
            is_at_risk: false,
          },
        });
        await tx.userStreakEvent.create({
          data: {
            user_id: userId,
            event_type: UserStreakEventType.STREAK_ACTIVE,
            streak_value: 1,
            week_date: currentWeekMonday,
          },
        });
        return created;
      }

      const { last_attended_week, current_streak, longest_streak, is_at_risk } =
        existing;

      if (
        last_attended_week &&
        last_attended_week.getTime() === currentWeekMonday.getTime()
      ) {
        return existing;
      }

      let newStreak: number;
      let newStreakStartDate: Date | null;

      if (!last_attended_week) {
        newStreak = 1;
        newStreakStartDate = currentWeekMonday;
      } else {
        const gapWeeks = differenceInWeeks(
          currentWeekMonday,
          last_attended_week,
        );

        if (gapWeeks === 1 || (gapWeeks === 2 && is_at_risk)) {
          newStreak = current_streak + 1;
          newStreakStartDate = existing.streak_start_date;
        } else {
          newStreak = 1;
          newStreakStartDate = currentWeekMonday;
        }
      }

      const newLongestStreak = Math.max(newStreak, longest_streak);

      const updated = await tx.userStreak.update({
        where: { user_id: userId },
        data: {
          current_streak: newStreak,
          longest_streak: newLongestStreak,
          streak_start_date: newStreakStartDate,
          last_attended_week: currentWeekMonday,
          is_at_risk: false,
          first_notified_at: null,
          second_notified_at: null,
        },
      });
      await tx.userStreakEvent.create({
        data: {
          user_id: userId,
          event_type: UserStreakEventType.STREAK_ACTIVE,
          streak_value: newStreak,
          week_date: currentWeekMonday,
        },
      });
      return updated;
    });
  }

  /**
   * Weekly freeze/loss evaluation for one studio. Uses `HomeStudio.timezone` for
   * `currentMonday` / `previousMonday`. Only includes users whose **subscription**
   * is for `studioId` and is not canceled (authoritative studio = subscription studio,
   * aligned with `UserStudioPipe`).
   */
  async processWeeklyStreakCheck(studioId: string): Promise<UserStreak[]> {
    const studio = await this.prisma.homeStudio.findUnique({
      where: { id: studioId },
      select: { timezone: true },
    });
    if (!studio) {
      return [];
    }

    if (!studio.timezone) {
      const err = new Error(
        `HomeStudio ${studioId} has no timezone configured — streak check aborted.`,
      );
      Sentry.withScope((scope) => {
        scope.setTransactionName('StreakService.processWeeklyStreakCheck');
        scope.setExtra('studioId', studioId);
        Sentry.captureException(err);
      });
      throw err;
    }
    const timezone = studio.timezone;
    const now = new Date();
    const currentMonday = this.getWeekMonday(now, timezone);
    const previousMonday = subDays(currentMonday, 7);

    const users = await this.prisma.userStreak.findMany({
      where: {
        ...this.streakCohortWhere(studioId),
        last_attended_week: { lt: previousMonday },
        current_streak: { gt: 0 },
      },
    });

    const atRiskIds: string[] = [];
    const resetIds: string[] = [];
    const atRiskUsers: UserStreak[] = [];
    const frozenEventRows: { user_id: string; streak_value: number }[] = [];
    const lostEventRows: { user_id: string }[] = [];

    for (const user of users) {
      const weeksSinceAttended = differenceInWeeks(
        currentMonday,
        user.last_attended_week!,
      );
      const weeksAbsent = weeksSinceAttended - 1;

      if (weeksAbsent === 1) {
        if (user.is_at_risk) {
          continue;
        }
        atRiskIds.push(user.id);
        atRiskUsers.push(user);
        frozenEventRows.push({
          user_id: user.user_id,
          streak_value: user.current_streak,
        });
      } else if (weeksAbsent >= 2) {
        resetIds.push(user.id);
        lostEventRows.push({ user_id: user.user_id });
      }
    }

    const txOps: Prisma.PrismaPromise<unknown>[] = [];

    if (atRiskIds.length > 0) {
      txOps.push(
        this.prisma.userStreak.updateMany({
          where: { id: { in: atRiskIds } },
          data: {
            is_at_risk: true,
            first_notified_at: null,
            second_notified_at: null,
          },
        }),
      );
      txOps.push(
        this.prisma.userStreakEvent.createMany({
          data: frozenEventRows.map((row) => ({
            user_id: row.user_id,
            event_type: UserStreakEventType.STREAK_FROZEN,
            streak_value: row.streak_value,
            week_date: previousMonday,
          })),
        }),
      );
    }

    if (resetIds.length > 0) {
      txOps.push(
        this.prisma.userStreak.updateMany({
          where: { id: { in: resetIds } },
          data: {
            current_streak: 0,
            is_at_risk: false,
            streak_start_date: null,
          },
        }),
      );
      txOps.push(
        this.prisma.userStreakEvent.createMany({
          data: lostEventRows.map((row) => ({
            user_id: row.user_id,
            event_type: UserStreakEventType.STREAK_LOST,
            streak_value: 0,
            week_date: previousMonday,
          })),
        }),
      );
    }

    if (txOps.length > 0) {
      await this.prisma.$transaction(txOps);
    }

    return atRiskUsers;
  }

  async getAtRiskUsers(studioId: string): Promise<UserStreak[]> {
    return this.prisma.userStreak.findMany({
      where: {
        ...this.streakCohortWhere(studioId),
        is_at_risk: true,
        second_notified_at: null,
      },
    });
  }

  /**
   * Removes users who already have a non-cancelled, non-waitlist booking at the
   * home studio this ISO calendar week — they don't need a nudge to book.
   */
  async filterUsersWithoutBookingThisWeek(
    studioId: string,
    timezone: string,
    users: UserStreak[],
  ): Promise<UserStreak[]> {
    if (users.length === 0) return [];
    const bookedUserIds = await this.userIdsWithBookingInWeek(
      users.map((u) => u.user_id),
      studioId,
      timezone,
    );
    return users.filter((u) => !bookedUserIds.has(u.user_id));
  }

  /**
   * Returns true when the user has a non-cancelled, non-waitlist booking at
   * their home studio in the current ISO calendar week. Used by the processor
   * as a safety net to skip sends after a booking is made post-enqueue.
   */
  async userHasScheduledBookingThisWeek(
    userId: string,
    studioId: string,
    timezone: string,
  ): Promise<boolean> {
    const bookedUserIds = await this.userIdsWithBookingInWeek(
      [userId],
      studioId,
      timezone,
    );
    return bookedUserIds.has(userId);
  }

  private getWeekBounds(
    anchorDate: Date,
    timezone: string,
  ): { weekStart: Date; weekEndExclusive: Date } {
    const weekStart = this.getWeekMonday(anchorDate, timezone);
    return { weekStart, weekEndExclusive: addDays(weekStart, 7) };
  }

  private async userIdsWithBookingInWeek(
    userIds: string[],
    studioId: string,
    timezone: string,
  ): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const { weekStart, weekEndExclusive } = this.getWeekBounds(
      new Date(),
      timezone,
    );
    const bookings = await this.prisma.booking.findMany({
      where: {
        user_id: { in: userIds },
        studio_id: studioId,
        deleted_at: null,
        NOT: { is_waitlist: true },
        date: { gte: weekStart, lt: weekEndExclusive },
      },
      select: { user_id: true },
    });
    return new Set(bookings.map((b) => b.user_id));
  }

  private getWeekMonday(date: Date, timezone: string): Date {
    const zonedDate = toZonedTime(date, timezone);
    const mondayInZone = startOfISOWeek(zonedDate);
    return fromZonedTime(mondayInZone, timezone);
  }

  /**
   * Users with an attendable subscription at this studio (cron / notify cohort).
   * Excludes CANCELED, PAUSED, and FUTURE — statuses that block studio door access
   * and make streak notifications irrelevant or confusing.
   */
  private streakCohortWhere(studioId: string): Prisma.UserStreakWhereInput {
    return {
      user: {
        subscription: {
          studio_id: studioId,
          status: {
            notIn: [
              SubscriptionStatus.CANCELED,
              SubscriptionStatus.PAUSED,
              SubscriptionStatus.FUTURE,
            ],
          },
        },
      },
    };
  }

  private deriveState(
    currentStreak: number,
    longestStreak: number,
    isAtRisk: boolean,
  ): StreakResponseDto['state'] {
    if (isAtRisk) return 'at_risk';
    if (currentStreak >= 1) return 'active';
    if (longestStreak > 0) return 'ended';
    return 'empty';
  }

  private deriveMessage(
    currentStreak: number,
    longestStreak: number,
    isAtRisk: boolean,
  ): StreakResponseDto['message'] {
    if (isAtRisk) {
      return {
        title: "Don't lose your streak!",
        subtitle: 'Book a class to keep your run going.',
      };
    }

    if (currentStreak >= 1) {
      if (currentStreak === 1) {
        return {
          title: "You've started a streak!",
          subtitle: 'One class this week keeps it going.',
        };
      }
      return {
        title: `You're on a ${currentStreak}-week streak`,
        subtitle: 'Great consistency.',
      };
    }

    if (longestStreak > 0) {
      const subtitle =
        longestStreak === 1
          ? 'Your longest streak was 1 week.'
          : `Your longest streak was ${longestStreak} weeks.`;
      return {
        title: 'Ready to start a new run?',
        subtitle,
      };
    }

    return {
      title: 'No streak yet',
      subtitle: 'Attend a class to start your first streak.',
    };
  }
}
