import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { Queue } from 'bullmq';
import { endOfMonth, startOfMonth } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  DEFAULT_CLASS_DURATION_IN_MINUTES,
  ORIENTATION_CLASS_TYPE_NAME,
} from 'src/common/constants';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { UserWithStudio } from 'src/common/pipes/user-studio.pipe';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { ActivityType, UserActivityMetrics } from './types/activityTypes';
import {
  SEGMENT_ATTENDANCE_QUEUE,
  SEGMENT_ATTENDANCE_SYNC_JOB,
} from './segment-attendance.constants';

type AttendedClassBreakdownRow = {
  class_type_name: string;
  class_count: number;
  favorite_start_time: string | null;
  favorite_time_count: number | null;
};

@Injectable()
export class ActivityService {
  private static readonly EXCLUDED_CLASS_TYPES = [ORIENTATION_CLASS_TYPE_NAME];

  constructor(
    private readonly prismaService: PrismaService,
    private readonly analyticsService: AnalyticsService,
    @InjectQueue(SEGMENT_ATTENDANCE_QUEUE)
    private readonly segmentAttendanceQueue: Queue,
  ) {}

  async create(activity: any): Promise<any> {
    try {
      await this.prismaService.activity.create({
        data: activity,
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Create activity')
        .captureException(error);

      console.log('Failed to create activity: ', error);
    }
  }

  async findByEventId(eventId: string): Promise<any> {
    try {
      await this.prismaService.activity.findFirst({
        where: { event_id: eventId },
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Find activity')
        .captureException(error);

      console.log('Failed to find activity by event id: ', error);
    }
  }

  async update(id: string, update: any): Promise<any> {
    try {
      await this.prismaService.activity.update({
        where: { id },
        data: update,
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Update activity')
        .captureException(error);

      console.log('Failed to update activity: ', error);
    }
  }

  async hasUserAttendedAnyClass(userId: string): Promise<boolean> {
    try {
      const attendedBookingsCount = await this.prismaService.activity.count({
        where: { user_id: userId, type: ActivityType.BOOKING_ATTENDED },
      });

      return attendedBookingsCount > 0;
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('User class attendance check')
        .captureException(error);

      console.log('Failed to check if user has attended class: ', error);
    }
  }

  /**
   * Enqueues a BullMQ job to refresh Segment attendance traits (DB + identify off the hot path).
   * Deduplicates per userId while a job is waiting, delayed, or active.
   */
  async syncAttendanceSegmentTraits(
    userId: string,
    excludedClassTypes: readonly string[] = ActivityService.EXCLUDED_CLASS_TYPES,
  ): Promise<void> {
    try {
      const jobId = `segment-attendance-sync-${userId}`;
      const existing = await this.segmentAttendanceQueue.getJob(jobId);
      if (existing) {
        const state = await existing.getState();
        if (
          state === 'waiting' ||
          state === 'delayed' ||
          state === 'active' ||
          state === 'paused'
        ) {
          return;
        }
        await existing.remove().catch(() => undefined);
      }

      await this.segmentAttendanceQueue.add(
        SEGMENT_ATTENDANCE_SYNC_JOB,
        {
          userId,
          excludedClassTypes: [...excludedClassTypes],
        },
        {
          jobId,
          removeOnComplete: true,
          removeOnFail: true,
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        },
      );
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Activity - enqueue Segment attendance traits')
        .captureException(error);
    }
  }

  /**
   * Runs DB aggregation and Segment identify. Invoked by {@link SegmentAttendanceSyncProcessor} only.
   */
  async executeSyncAttendanceSegmentTraits(
    userId: string,
    excludedClassTypes: readonly string[],
  ): Promise<void> {
    try {
      const subscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: { studio: true },
      });

      if (!subscription?.studio) {
        return;
      }

      const studioTimezone = subscription.studio.timezone;
      const now = new Date();
      const { monthStartUtc, monthEndUtc } =
        ActivityService.getMonthUtcRangeInStudioTimezone(studioTimezone, now);

      const [attendedClassesThisMonth, totalAttendedClasses] =
        await Promise.all([
          this.countAttendedBookingsInMonthRange(
            userId,
            monthStartUtc,
            monthEndUtc,
          ),
          this.countLifetimeAttendedClassesExcludingTypes(
            userId,
            excludedClassTypes,
          ),
        ]);

      await this.analyticsService.identify(userId, {
        total_attended_classes: totalAttendedClasses,
        attended_classes_this_month: attendedClassesThisMonth,
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Activity - Segment attendance traits')
        .captureException(error);
    }
  }

  private static getMonthUtcRangeInStudioTimezone(
    studioTimezone: string,
    now: Date,
  ): { monthStartUtc: Date; monthEndUtc: Date } {
    const monthStartUtc = fromZonedTime(
      startOfMonth(toZonedTime(now, studioTimezone)),
      studioTimezone,
    );
    const monthEndUtc = fromZonedTime(
      endOfMonth(toZonedTime(now, studioTimezone)),
      studioTimezone,
    );
    return { monthStartUtc, monthEndUtc };
  }

  private getExcludedClassTypeSqlFragment(
    excludedClassTypes: readonly string[],
  ): Prisma.Sql {
    return excludedClassTypes.length
      ? Prisma.sql`AND CT.name NOT IN (${Prisma.join(excludedClassTypes)})`
      : Prisma.empty;
  }

  private async countAttendedBookingsInMonthRange(
    userId: string,
    monthStartUtc: Date,
    monthEndUtc: Date,
  ): Promise<number> {
    return this.prismaService.booking.count({
      where: {
        user_id: userId,
        deleted_at: null,
        date: {
          gte: monthStartUtc,
          lt: monthEndUtc,
        },
        activity: {
          some: {
            type: ActivityType.BOOKING_ATTENDED,
          },
        },
      },
    });
  }

  private async countLifetimeAttendedClassesExcludingTypes(
    userId: string,
    excludedClassTypes: readonly string[] = ActivityService.EXCLUDED_CLASS_TYPES,
  ): Promise<number> {
    const excludedFragment =
      this.getExcludedClassTypeSqlFragment(excludedClassTypes);
    const rows = await this.prismaService.$queryRaw<[{ count: number }]>(
      Prisma.sql`
        SELECT COUNT(DISTINCT BK.id)::int AS count
        FROM "Booking" BK
        INNER JOIN "Activity" ACT
          ON ACT.booking_id = BK.id
          AND ACT.type = ${ActivityType.BOOKING_ATTENDED}
          AND ACT.user_id = ${userId}
        INNER JOIN "ClassInstance" CI
          ON CI.id = BK.class_id
        INNER JOIN "ClassType" CT
          ON CT.id = CI.class_type_id
        WHERE BK.user_id = ${userId}
          AND BK.deleted_at IS NULL
          ${excludedFragment}
      `,
    );
    return rows[0]?.count ?? 0;
  }

  private async fetchAttendedClassBreakdownRows(
    userId: string,
    excludedClassTypes: readonly string[] = ActivityService.EXCLUDED_CLASS_TYPES,
  ): Promise<AttendedClassBreakdownRow[]> {
    const excludedFragment =
      this.getExcludedClassTypeSqlFragment(excludedClassTypes);
    return this.prismaService.$queryRaw<AttendedClassBreakdownRow[]>(
      Prisma.sql`
      WITH attended AS (
        SELECT DISTINCT ON (BK.id)
          BK.id,
          CT.name AS class_type_name,
          CI.start_time
        FROM "Booking" BK
        INNER JOIN "Activity" ACT
          ON ACT.booking_id = BK.id
          AND ACT.type = ${ActivityType.BOOKING_ATTENDED}
          AND ACT.user_id = ${userId}
        INNER JOIN "ClassInstance" CI
          ON CI.id = BK.class_id
        INNER JOIN "ClassType" CT
          ON CT.id = CI.class_type_id
        WHERE BK.user_id = ${userId}
          AND BK.deleted_at IS NULL
          ${excludedFragment}
        ORDER BY BK.id
      ),
      type_counts AS (
        SELECT
          class_type_name,
          COUNT(*)::int AS class_count
        FROM attended ATT
        GROUP BY class_type_name
      ),
      ranked_times AS (
        SELECT
          ATT.class_type_name,
          ATT.start_time,
          COUNT(*)::int AS time_count,
          ROW_NUMBER() OVER (
            PARTITION BY ATT.class_type_name
            ORDER BY COUNT(*) DESC, ATT.start_time ASC
          ) AS rn
        FROM attended ATT
        WHERE ATT.start_time IS NOT NULL
        GROUP BY ATT.class_type_name, ATT.start_time
      )
      SELECT
        TC.class_type_name,
        TC.class_count,
        RT.start_time AS favorite_start_time,
        RT.time_count AS favorite_time_count
      FROM type_counts TC
      LEFT JOIN ranked_times RT
        ON RT.class_type_name = TC.class_type_name
        AND RT.rn = 1
      ORDER BY TC.class_count DESC, TC.class_type_name ASC;
    `,
    );
  }

  @CatchWithSentry('Get user activity metrics', { rethrowError: true })
  async getUserActivityMetrics(
    userWithStudio: UserWithStudio,
    excludedClassTypes: readonly string[] = ActivityService.EXCLUDED_CLASS_TYPES,
  ): Promise<UserActivityMetrics> {
    const userId = userWithStudio.userId;
    const studioTimezone = userWithStudio.studio.timezone;
    const now = new Date();

    const { monthStartUtc, monthEndUtc } =
      ActivityService.getMonthUtcRangeInStudioTimezone(studioTimezone, now);

    const attendedClassesThisMonth =
      await this.countAttendedBookingsInMonthRange(
        userId,
        monthStartUtc,
        monthEndUtc,
      );

    const rows = await this.fetchAttendedClassBreakdownRows(
      userId,
      excludedClassTypes,
    );

    const totalAttendedClasses = rows.reduce(
      (sum, row) => sum + row.class_count,
      0,
    );

    const favoriteClassType = rows[0];

    const favoriteClassTimeStart = favoriteClassType
      ? favoriteClassType.favorite_start_time ?? undefined
      : undefined;

    const favoriteTimeCount = favoriteClassType
      ? favoriteClassType.favorite_time_count ?? 0
      : null;

    const totalPilatesTime = Math.trunc(
      (totalAttendedClasses * DEFAULT_CLASS_DURATION_IN_MINUTES) / 60,
    );

    const classTypeCounts = rows.map((row) => ({
      class_type_name: row.class_type_name,
      count: row.class_count,
    }));

    const maxClassTypeCount = classTypeCounts.length
      ? Math.max(...classTypeCounts.map((c) => c.count))
      : null;

    const totalClasses = totalAttendedClasses;
    const showWholeScreen = totalClasses >= 3;
    const showDidYouKnow = totalClasses >= 10;
    const showFavoriteTime = totalClasses >= 5 || favoriteTimeCount > 1;

    return {
      attended_classes_this_month: attendedClassesThisMonth,
      total_attended_classes: totalAttendedClasses,
      total_pilates_time: totalPilatesTime,
      class_type_counts: classTypeCounts,
      favorite_class_time: favoriteClassType
        ? {
            class_type_name: favoriteClassType.class_type_name,
            count: favoriteClassType.class_count,
            class_time_start: favoriteClassTimeStart
              ? favoriteClassTimeStart.slice(0, 5)
              : favoriteClassTimeStart,
          }
        : null,
      max_class_type_count: maxClassTypeCount,
      show_whole_screen: showWholeScreen,
      show_did_you_know: showDidYouKnow,
      show_favorite_time: favoriteClassType ? showFavoriteTime : false,
    };
  }
}
