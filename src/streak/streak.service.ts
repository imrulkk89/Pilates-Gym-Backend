import { Injectable } from '@nestjs/common';
import { UserStreak } from '@prisma/client';
import { startOfISOWeek, subDays } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { PrismaService } from 'src/prisma/prisma.service';
import { StreakResponseDto } from './dto/streak-response.dto';

const BOOKING_ATTENDED_TYPE = 'booking.attended';
const SHOW_STREAK_MIN_ATTENDED = 3;
const PROGRESS_TOTAL = 10;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class StreakService {
  constructor(private readonly prisma: PrismaService) {}

  async getStreakData(userId: string): Promise<StreakResponseDto> {
    const [userStreak, totalAttended] = await Promise.all([
      this.prisma.userStreak.findUnique({ where: { user_id: userId } }),
      this.prisma.activity.count({
        where: { user_id: userId, type: BOOKING_ATTENDED_TYPE },
      }),
    ]);

    const current_streak = userStreak?.current_streak ?? 0;
    const longest_streak = userStreak?.longest_streak ?? 0;
    const is_at_risk = userStreak?.is_at_risk ?? false;
    const show_streak = totalAttended >= SHOW_STREAK_MIN_ATTENDED;
    const progress_segments = Math.min(current_streak, PROGRESS_TOTAL);

    return {
      current_streak,
      longest_streak,
      streak_start_date: userStreak?.streak_start_date?.toISOString() ?? null,
      is_at_risk,
      show_streak,
      progress_segments,
      progress_total: PROGRESS_TOTAL,
      state: this.deriveState(current_streak, longest_streak, is_at_risk),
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
      return this.prisma.userStreak.create({
        data: {
          user_id: userId,
          current_streak: 1,
          longest_streak: 1,
          streak_start_date: currentWeekMonday,
          last_attended_week: currentWeekMonday,
          is_at_risk: false,
        },
      });
    }

    const { last_attended_week, current_streak, longest_streak, is_at_risk } =
      existing;

    // Already attended this week – no-op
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
      const gapWeeks = Math.round(
        (currentWeekMonday.getTime() - last_attended_week.getTime()) / WEEK_MS,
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

    return this.prisma.userStreak.update({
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
  }

  async processWeeklyStreakCheck(): Promise<UserStreak[]> {
    const timezone = await this.getStudioTimezone();
    const now = new Date();
    const currentMonday = this.getWeekMonday(now, timezone);
    const previousMonday = subDays(currentMonday, 7);

    const users = await this.prisma.userStreak.findMany({
      where: {
        last_attended_week: { lt: previousMonday },
        current_streak: { gt: 0 },
      },
    });

    const atRiskIds: string[] = [];
    const resetIds: string[] = [];
    const atRiskUsers: UserStreak[] = [];

    for (const user of users) {
      const gapMs =
        currentMonday.getTime() - user.last_attended_week!.getTime();
      const weeksSinceAttended = Math.round(gapMs / WEEK_MS);
      const weeksAbsent = weeksSinceAttended - 1;

      if (weeksAbsent === 1) {
        atRiskIds.push(user.id);
        atRiskUsers.push(user);
      } else if (weeksAbsent >= 2) {
        resetIds.push(user.id);
      }
    }

    if (atRiskIds.length > 0) {
      await this.prisma.userStreak.updateMany({
        where: { id: { in: atRiskIds } },
        data: {
          is_at_risk: true,
          first_notified_at: null,
          second_notified_at: null,
        },
      });
    }

    if (resetIds.length > 0) {
      await this.prisma.userStreak.updateMany({
        where: { id: { in: resetIds } },
        data: {
          current_streak: 0,
          is_at_risk: false,
          streak_start_date: null,
        },
      });
    }

    return atRiskUsers;
  }

  async getAtRiskUsers(
    notificationLevel: 'first' | 'second',
  ): Promise<UserStreak[]> {
    if (notificationLevel === 'first') {
      return this.prisma.userStreak.findMany({
        where: { is_at_risk: true, first_notified_at: null },
      });
    }

    return this.prisma.userStreak.findMany({
      where: {
        is_at_risk: true,
        first_notified_at: { not: null },
        second_notified_at: null,
      },
    });
  }

  private getWeekMonday(date: Date, timezone: string): Date {
    const zonedDate = toZonedTime(date, timezone);
    const mondayInZone = startOfISOWeek(zonedDate);
    return fromZonedTime(mondayInZone, timezone);
  }

  private async getStudioTimezone(): Promise<string> {
    const studio = await this.prisma.homeStudio.findFirst({
      select: { timezone: true },
    });
    return studio?.timezone ?? 'UTC';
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
      return {
        title: `You're on a ${currentStreak}-week streak`,
        subtitle:
          currentStreak === 1
            ? 'One class this week keeps it going.'
            : 'Great consistency.',
      };
    }

    if (longestStreak > 0) {
      const longestDesc =
        longestStreak === 1
          ? 'You attended for 1 week before. Ready to keep going?'
          : `Your longest streak was ${longestStreak} weeks.`;
      return {
        title: 'Ready to start a new run?',
        subtitle: longestDesc,
      };
    }

    return {
      title: 'No streak yet',
      subtitle: 'Attend a class to start your first streak.',
    };
  }
}
