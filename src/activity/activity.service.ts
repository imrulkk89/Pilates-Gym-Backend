import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { endOfMonth, startOfMonth } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  DEFAULT_CLASS_DURATION_IN_MINUTES,
  ORIENTATION_CLASS_TYPE_NAME,
} from 'src/common/constants';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { UserWithStudio } from 'src/common/pipes/user-studio.pipe';
import { PrismaService } from 'src/prisma/prisma.service';
import { ActivityType, UserActivityMetrics } from './types/activityTypes';

@Injectable()
export class ActivityService {
  private static readonly EXCLUDED_CLASS_TYPES = [ORIENTATION_CLASS_TYPE_NAME];

  constructor(private readonly prismaService: PrismaService) {}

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

  @CatchWithSentry('Get user activity metrics', { rethrowError: true })
  async getUserActivityMetrics(
    userWithStudio: UserWithStudio,
  ): Promise<UserActivityMetrics> {
    const excludedClassTypesArray = ActivityService.EXCLUDED_CLASS_TYPES;
    const userId = userWithStudio.userId;
    const studioTimezone = userWithStudio.studio.timezone;

    // Define the range [monthStartUtc, monthEndUtc] for the current month in studio timezone
    const now = new Date();

    // Get the start of the current month in studio's timezone, then convert to UTC
    const monthStartUtc = fromZonedTime(
      startOfMonth(toZonedTime(now, studioTimezone)),
      studioTimezone,
    );
    // Get the end of the current month in studio's timezone, then convert to UTC
    const monthEndUtc = fromZonedTime(
      endOfMonth(toZonedTime(now, studioTimezone)),
      studioTimezone,
    );

    const attendedClassesThisMonth = await this.prismaService.booking.count({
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

    const excludedClassTypeClause = excludedClassTypesArray.length
      ? Prisma.sql`AND CT.name NOT IN (${Prisma.join(excludedClassTypesArray)})`
      : Prisma.empty;

    const rows = await this.prismaService.$queryRaw<
      Array<{
        class_type_name: string;
        class_count: number;
        favorite_start_time: string | null;
        favorite_time_count: number | null;
      }>
    >(Prisma.sql`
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
          ${excludedClassTypeClause}
        ORDER BY BK.id
      ),
      type_counts AS (
        SELECT
          class_type_name,
          COUNT(*)::int AS class_count
        FROM attended ATT
        GROUP BY class_type_name
      ),
      -- For each class type, rank start times by how often the user attended; rn=1 is the "favorite" time.
      ranked_times AS (
        SELECT
          ATT.class_type_name,
          ATT.start_time,
          COUNT(*)::int AS time_count,
          -- Assign rank per class type: most-attended time first, then earliest time for ties.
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
    `);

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

    // Calculate the total pilates time in minutes and truncate to nearest integer as we show "40+ hours" in the UI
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
