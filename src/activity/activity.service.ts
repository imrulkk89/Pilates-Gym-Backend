import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { addMonths, startOfMonth } from 'date-fns';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { PrismaService } from 'src/prisma/prisma.service';
import { ActivityType, UserActivityMetrics } from './types/activityTypes';

@Injectable()
export class ActivityService {
  private static readonly EXCLUDED_CLASS_TYPES = ['Orientation'];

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
  async getUserActivityMetrics(userId: string): Promise<UserActivityMetrics> {
    const excludedClassTypeName = ActivityService.EXCLUDED_CLASS_TYPES;
    const classDurationInMinutes = 45;  // Default duration in minutes

    const excludedClassTypeClause = excludedClassTypeName.length
      ? Prisma.sql`AND CT.name NOT IN (${Prisma.join(excludedClassTypeName)})`
      : Prisma.empty;

    const now = new Date();
    const monthStart = startOfMonth(now);
    const nextMonthStart = addMonths(monthStart, 1);

    const bookedClassesThisMonth = await this.prismaService.booking.count({
      where: {
        user_id: userId,
        deleted_at: null,
        date: {
          gte: monthStart,
          lt: nextMonthStart,
        },
      },
    });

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
    `);

    const totalAttendedClasses = rows.reduce(
      (sum, row) => sum + row.class_count,
      0,
    );

    const favoriteClassType = rows[0];

    const favoriteClassTimeStart = favoriteClassType
      ? favoriteClassType.favorite_start_time ?? undefined
      : undefined;

    const favouriteTimeCount = favoriteClassType
      ? favoriteClassType.favorite_time_count ?? 0
      : 0;

    const totalPilatesTime = (totalAttendedClasses * classDurationInMinutes) / 60;

    const classTypeCounts = rows.map((row) => ({
      class_type_name: row.class_type_name,
      count: row.class_count,
    }));

    const maxClassTypeCount = classTypeCounts.length
      ? Math.max(...classTypeCounts.map((c) => c.count))
      : 0;

    const totalClasses = totalAttendedClasses;
    const showWholeScreen = totalClasses >= 3;
    const showDidYouKnow = totalClasses >= 10;
    const showFavouriteTime = totalClasses >= 5 || favouriteTimeCount > 1;

    return {
      booked_classes_this_month: bookedClassesThisMonth,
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
      show_favorite_time: favoriteClassType ? showFavouriteTime : false,
    };
  }
}
