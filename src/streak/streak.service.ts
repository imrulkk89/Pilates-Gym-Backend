import { Injectable } from '@nestjs/common';
import { Prisma, UserStreak, UserStreakEventType } from '@prisma/client';
import { differenceInWeeks, startOfISOWeek, subDays } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  StreakAchievementTier,
  StreakResponseDto,
} from './dto/streak-response.dto';

const TIER_LABEL: Record<Exclude<StreakAchievementTier, 'none'>, string> = {
  spark: 'Spark',
  habit: 'Habit',
  ritual: 'Ritual',
  lifestyle: 'Lifestyle',
};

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
        show_streak: false,
        achievement_tier: 'none',
        next_tier: null,
        weeks_until_next_tier: null,
        milestone_subtitle: null,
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
    const achievement_tier = this.tierForStreak(current_streak);
    const { next_tier, weeks_until_next_tier } =
      this.nextTierAndWeeks(current_streak);
    const milestone_subtitle = this.buildMilestoneSubtitle(
      current_streak,
      next_tier,
      weeks_until_next_tier,
    );
    const state = this.deriveState(current_streak, longest_streak, is_at_risk);

    return {
      current_streak,
      longest_streak,
      streak_start_date: userStreak.streak_start_date?.toISOString() ?? null,
      is_at_risk,
      show_streak: state !== 'empty',
      achievement_tier,
      next_tier,
      weeks_until_next_tier,
      milestone_subtitle,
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

    const existing = await this.prisma.userStreak.findUnique({
      where: { user_id: userId },
    });

    if (!existing) {
      const [created] = await this.prisma.$transaction([
        this.prisma.userStreak.create({
          data: {
            user_id: userId,
            current_streak: 1,
            longest_streak: 1,
            streak_start_date: currentWeekMonday,
            last_attended_week: currentWeekMonday,
            is_at_risk: false,
          },
        }),
        this.prisma.userStreakEvent.create({
          data: {
            user_id: userId,
            event_type: UserStreakEventType.STREAK_STARTED,
            streak_value: 1,
            week_date: currentWeekMonday,
          },
        }),
      ]);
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
    let eventType: UserStreakEventType;

    if (!last_attended_week) {
      newStreak = 1;
      newStreakStartDate = currentWeekMonday;
      eventType = UserStreakEventType.STREAK_STARTED;
    } else {
      const gapWeeks = differenceInWeeks(currentWeekMonday, last_attended_week);

      if (gapWeeks === 1 || (gapWeeks === 2 && is_at_risk)) {
        newStreak = current_streak + 1;
        newStreakStartDate = existing.streak_start_date;
        eventType = is_at_risk
          ? UserStreakEventType.STREAK_RESTORED
          : UserStreakEventType.STREAK_EXTENDED;
      } else {
        newStreak = 1;
        newStreakStartDate = currentWeekMonday;
        eventType = UserStreakEventType.STREAK_STARTED;
      }
    }

    const newLongestStreak = Math.max(newStreak, longest_streak);

    const [updated] = await this.prisma.$transaction([
      this.prisma.userStreak.update({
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
      }),
      this.prisma.userStreakEvent.create({
        data: {
          user_id: userId,
          event_type: eventType,
          streak_value: newStreak,
          week_date: currentWeekMonday,
        },
      }),
    ]);

    return updated;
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

    const timezone = studio.timezone ?? 'UTC';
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

  async getAtRiskUsers(
    notificationLevel: 'first' | 'second',
    studioId: string,
  ): Promise<UserStreak[]> {
    if (notificationLevel === 'first') {
      return this.prisma.userStreak.findMany({
        where: {
          ...this.streakCohortWhere(studioId),
          is_at_risk: true,
          first_notified_at: null,
        },
      });
    }

    return this.prisma.userStreak.findMany({
      where: {
        ...this.streakCohortWhere(studioId),
        is_at_risk: true,
        first_notified_at: { not: null },
        second_notified_at: null,
      },
    });
  }

  private tierForStreak(current: number): StreakAchievementTier {
    if (current <= 0) return 'none';
    if (current <= 4) return 'spark';
    if (current <= 9) return 'habit';
    if (current <= 19) return 'ritual';
    return 'lifestyle';
  }

  private nextTierAndWeeks(current: number): {
    next_tier: StreakAchievementTier | null;
    weeks_until_next_tier: number | null;
  } {
    if (current <= 0) {
      return { next_tier: 'spark', weeks_until_next_tier: 1 };
    }
    if (current < 5) {
      return { next_tier: 'habit', weeks_until_next_tier: 5 - current };
    }
    if (current < 10) {
      return { next_tier: 'ritual', weeks_until_next_tier: 10 - current };
    }
    if (current < 20) {
      return { next_tier: 'lifestyle', weeks_until_next_tier: 20 - current };
    }
    return { next_tier: null, weeks_until_next_tier: null };
  }

  private buildMilestoneSubtitle(
    currentStreak: number,
    nextTier: StreakAchievementTier | null,
    weeksUntil: number | null,
  ): string | null {
    if (
      currentStreak < 1 ||
      nextTier === null ||
      weeksUntil === null ||
      nextTier === 'none' ||
      nextTier === 'spark'
    ) {
      return null;
    }
    const label = TIER_LABEL[nextTier];
    const weekWord = weeksUntil === 1 ? 'week' : 'weeks';
    return `${weeksUntil} more ${weekWord} to build Pilates into a life-changing ${label}.`;
  }

  private getWeekMonday(date: Date, timezone: string): Date {
    const zonedDate = toZonedTime(date, timezone);
    const mondayInZone = startOfISOWeek(zonedDate);
    return fromZonedTime(mondayInZone, timezone);
  }

  /** Users with a non-canceled subscription at this studio (cron / notify cohort). */
  private streakCohortWhere(studioId: string): Prisma.UserStreakWhereInput {
    return {
      user: {
        subscription: {
          studio_id: studioId,
          status: { not: SubscriptionStatus.CANCELED },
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
