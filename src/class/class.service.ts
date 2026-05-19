import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WeekDay } from '@prisma/client';
import {
  addDays,
  differenceInWeeks,
  endOfDay,
  format,
  isAfter,
  isWithinInterval,
  startOfDay,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { ORIENTATION_CLASS_TYPE_NAME } from 'src/common/constants';
import { LogExecutionTime } from 'src/decorators/performance.decorator';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { UnbookableReason } from 'src/booking/types';
import {
  BaseClassTemplateRow,
  ClassEntry,
  ClassInstanceData,
  ClassTemplateRow,
  EnrichedClassEntry,
} from './types';

export type {
  BaseClassTemplateRow,
  ClassEntry,
  ClassInstanceData,
  ClassTemplateRow,
  EnrichedClassEntry,
  UnbookableReason,
};

const MAX_UPCOMING_SLOT_COUNT = 3;

@Injectable()
export class ClassService {
  constructor(
    private readonly prismaService: PrismaService,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {}

  async getOfferedClass(
    studioId: string,
    weekDay: WeekDay,
    selected_date: Date,
    filters: string[],
  ) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
    });

    const queryString: Prisma.Sql = Prisma.sql`
              SELECT
                BS.class_size AS class_size,
                BS.wait_list_spaces AS waitlist_seats,
                BS.is_wait_list_enabled,
                0 AS booked_slots,
                CTE.id AS class_id,
                CTE.schedule_id AS schedule_id,
                CTE.week_day AS week_day,
                CTE.start_time AS start_time,
                CTE.end_time AS end_time,
                CTE.is_peak_class AS is_peak_class,
                CT.id AS class_type_id,
                CT.name AS name,
                CT.description AS description,
                CT.image_url AS image_url,
                CL.name AS class_level
              FROM
                public."ClassTemplate" AS CTE
              JOIN
                public."Schedule" AS SCH ON CTE.schedule_id = SCH.id
              JOIN
                public."ClassType" AS CT ON CTE.class_type_id = CT.id
              JOIN
                public."ClassLevel" AS CL ON CT.class_level_id = CL.id
              JOIN
                public."BookingSettings" AS BS ON BS.studio_id = SCH.studio_id
              WHERE
                SCH.studio_id = ${studioId}
                AND SCH.start_date <= ${selected_date}::DATE
                AND (SCH.end_date >= ${selected_date}::DATE OR SCH.end_date IS NULL)
                AND CTE.week_day = ${weekDay}::public."WeekDay"
                ${filters.length > 0 ? Prisma.sql`AND CTE.class_type_id IN (${Prisma.join(filters, ',')})` : Prisma.empty}
              ORDER BY
                SCH.start_date, CTE.start_time;
            `;

    const classTemplateList =
      await this.prismaService.$queryRaw<BaseClassTemplateRow[]>(queryString);

    // startDate === start of selected day converted to UTC
    const startDate = fromZonedTime(startOfDay(selected_date), studio.timezone);
    // endDate === end of selected day converted to UTC
    const endDate = fromZonedTime(endOfDay(selected_date), studio.timezone);

    // Fetch all class instances
    const classTemplateIds = classTemplateList.map(
      (template) => template.class_id,
    );
    const classInstances = await this.getClassInstances(
      classTemplateIds,
      startDate,
      endDate,
    );

    // Group class instances by class_template_id
    const classInstancesMap = new Map<string, ClassInstanceData[]>();
    classInstances.forEach((instance) => {
      if (!classInstancesMap.has(instance.class_template_id)) {
        classInstancesMap.set(instance.class_template_id, []);
      }
      classInstancesMap.get(instance.class_template_id)!.push(instance);
    });

    // Process class templates and associate with class instances
    const result = classTemplateList.map((classTemplate) => {
      const instances = classInstancesMap.get(classTemplate.class_id) || [];

      if (instances.length === 0) {
        return {
          ...classTemplate,
          is_class_full: classTemplate.booked_slots >= classTemplate.class_size,
          is_waitlist_full:
            classTemplate.booked_slots >=
            classTemplate.class_size + classTemplate.waitlist_seats,
          instance: false,
        };
      }

      const classInstance = instances.find((instance) => !instance.is_deleted);

      if (!classInstance) {
        return null;
      }

      const capacityOptions = {
        is_class_full: classInstance.booked_slots >= classInstance.class_size,
        is_waitlist_full:
          classInstance.booked_slots >=
          classInstance.class_size + classTemplate.waitlist_seats,
      };

      return {
        ...classTemplate,
        ...classInstance,
        ...capacityOptions,
        class_template_id: classTemplate.class_id,
        instance: true,
      };
    });

    return result.filter((item) => !!item);
  }

  async getClassInstances(
    classTemplateIds: string[],
    startDate: Date,
    endDate: Date,
  ) {
    const classInstances = await this.prismaService.classInstance.findMany({
      where: {
        class_template_id: { in: classTemplateIds },
        start_date: { gte: startDate },
        end_date: { lte: endDate },
      },
      include: {
        class_type: {
          select: {
            id: true,
            name: true,
            description: true,
            image_url: true,
          },
        },
        bookings: {
          where: { deleted_at: null },
          select: { id: true },
        },
      },
      orderBy: {
        start_date: 'asc',
      },
    });

    return classInstances.map((ci) => ({
      class_id: ci.id,
      start_time: ci.start_time,
      end_time: ci.end_time,
      end_date: ci.end_date,
      start_date: ci.start_date,
      class_size: ci.class_size,
      is_deleted: ci.is_deleted,
      class_template_id: ci.class_template_id,
      class_type_id: ci.class_type.id,
      name: ci.class_type.name,
      description: ci.class_type.description,
      image_url: ci.class_type.image_url,
      booked_slots: ci.bookings.length,
    }));
  }

  private buildDatedClassTemplateQuery(
    studioId: string,
    timezone: string,
    datesCte: Prisma.Sql,
    classFilter: Prisma.Sql,
  ): Prisma.Sql {
    // The Schedule start_date/end_date predicates are evaluated per row of
    // the `dates` CTE, so a window that spans multiple Schedule records
    // resolves each date to the ClassTemplate from the Schedule that
    // actually covers it. This means a single result set can legitimately
    // contain ClassTemplates with different schedule_ids (and different
    // class_ids) for the same week_day/start_time when the window crosses
    // a schedule boundary.
    return Prisma.sql`
      ${datesCte}
      SELECT
        BS.class_size,
        BS.wait_list_spaces AS waitlist_seats,
        BS.is_wait_list_enabled,
        0 AS booked_slots,
        CTE.id AS class_id,
        CTE.schedule_id,
        CTE.week_day,
        CTE.start_time,
        CTE.end_time,
        CTE.is_peak_class,
        CT.id AS class_type_id,
        CT.name,
        CT.description,
        CT.image_url,
        CL.name AS class_level,
        (dates.class_date + CTE.start_time::TIME) AT TIME ZONE ${timezone} AS start_date,
        (dates.class_date + CTE.end_time::TIME) AT TIME ZONE ${timezone} AS end_date
      FROM public."ClassTemplate" AS CTE
      JOIN public."Schedule" AS SCH ON CTE.schedule_id = SCH.id
      JOIN public."ClassType" AS CT ON CTE.class_type_id = CT.id
      JOIN public."ClassLevel" AS CL ON CT.class_level_id = CL.id
      JOIN public."BookingSettings" AS BS ON BS.studio_id = SCH.studio_id
      JOIN dates ON dates.day_name = CTE.week_day::TEXT
      WHERE SCH.studio_id = ${studioId}
        AND SCH.start_date <= dates.class_date
        AND (SCH.end_date >= dates.class_date OR SCH.end_date IS NULL)
        ${classFilter}
      ORDER BY dates.class_date, CTE.start_time;
    `;
  }

  private overlayClassInstances(
    templates: ClassTemplateRow[],
    instances: ClassInstanceData[],
    timezone: string,
  ): ClassEntry[] {
    const instancesMap = new Map<string, ClassInstanceData[]>();
    instances.forEach((instance) => {
      const dateKey = format(
        toZonedTime(instance.start_date, timezone),
        'yyyy-MM-dd',
      );
      const key = `${instance.class_template_id}_${dateKey}`;
      const bucket = instancesMap.get(key) ?? [];
      bucket.push(instance);
      instancesMap.set(key, bucket);
    });

    return templates
      .map((template): ClassEntry | null => {
        const dateKey = format(
          toZonedTime(template.start_date, timezone),
          'yyyy-MM-dd',
        );
        const key = `${template.class_id}_${dateKey}`;
        const candidates = instancesMap.get(key) ?? [];
        const instance = candidates.find((candidate) => !candidate.is_deleted);

        if (!instance && candidates.length > 0) {
          return null;
        }

        if (!instance) {
          return {
            ...template,
            class_instance_id: null,
            is_class_full:
              template.booked_slots >= template.class_size,
            is_waitlist_full:
              template.booked_slots >=
              template.class_size + template.waitlist_seats,
            instance: false,
          };
        }

        return {
          ...template,
          ...instance,
          class_instance_id: instance.class_id,
          class_template_id: template.class_id,
          is_class_full: instance.booked_slots >= instance.class_size,
          is_waitlist_full:
            instance.booked_slots >=
            instance.class_size + template.waitlist_seats,
          instance: true,
        };
      })
      .filter((item): item is ClassEntry => item !== null);
  }

  @LogExecutionTime()
  async getOrientationClasses(studioId: string) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
      include: {
        capacity_settings: true,
      },
    });

    if (!studio) {
      throw new NotFoundException(`Studio with id "${studioId}" not found`);
    }

    const studioLaunchDate = studio.capacity_settings.launch_date;
    const rangeStartDate = isAfter(studioLaunchDate, new Date())
      ? studioLaunchDate
      : new Date();

    const rangeStartDateFormatted = format(
      toZonedTime(rangeStartDate, studio.timezone),
      'yyyy-MM-dd',
    );

    const datesCte = Prisma.sql`
      WITH dates AS (
        SELECT d::DATE AS class_date,
               UPPER(TO_CHAR(d, 'FMDAY')) AS day_name
        FROM generate_series(${rangeStartDateFormatted}::DATE, ${rangeStartDateFormatted}::DATE + INTERVAL '20 days', '1 day') AS d
      )
    `;

    const classFilter = Prisma.sql`
      AND LOWER(CT.name) = ${ORIENTATION_CLASS_TYPE_NAME.toLowerCase()}
      AND dates.class_date > ${rangeStartDateFormatted}::DATE
    `;

    const queryString = this.buildDatedClassTemplateQuery(
      studioId,
      studio.timezone,
      datesCte,
      classFilter,
    );

    const classTemplateList =
      await this.prismaService.$queryRaw<ClassTemplateRow[]>(queryString);

    if (classTemplateList.length === 0) {
      return [];
    }

    const rangeStartInStudioTz = toZonedTime(rangeStartDate, studio.timezone);
    const startDate = fromZonedTime(
      startOfDay(rangeStartInStudioTz),
      studio.timezone,
    );
    const endDate = fromZonedTime(
      endOfDay(addDays(rangeStartInStudioTz, 20)),
      studio.timezone,
    );

    const classTemplateIds = classTemplateList.map(
      (template) => template.class_id,
    );
    const classInstances = await this.getClassInstances(
      classTemplateIds,
      startDate,
      endDate,
    );

    return this.overlayClassInstances(
      classTemplateList,
      classInstances,
      studio.timezone,
    );
  }

  async getVisibleClassTypes() {
    return await this.prismaService.classType.findMany({
      where: { is_visible: true },
    });
  }

  /**
   * Returns the next N weekly date strings (yyyy-MM-dd) following a given anchor
   * date, evaluated in the provided IANA timezone.
   *
   * The anchor itself is excluded: dates start at anchor + 7 days and step by
   * 7 days thereafter. Formatting happens in the target timezone so the output
   * reflects local calendar days rather than UTC, which matters for studios
   * near day boundaries.
   *
   * @param anchorDate - Reference date; the first result is exactly one week later.
   * @param timezone - IANA timezone used to interpret and format the dates (e.g. 'America/New_York').
   * @param count - Number of weekly dates to return. Defaults to 3.
   * @returns Array of `count` date strings in `yyyy-MM-dd` format, ordered chronologically.
   *
   * @example
   * // anchorDate = 2026-04-20T14:00:00Z (a Monday), timezone = 'America/New_York'
   * getNextWeeklyDates(anchorDate, 'America/New_York');
   * // => ['2026-04-27', '2026-05-04', '2026-05-11']
   *
   * @example
   * // Request only the next two weekly dates
   * getNextWeeklyDates(anchorDate, 'America/New_York', 2);
   * // => ['2026-04-27', '2026-05-04']
   */
  private getNextWeeklyDates(
    anchorDate: Date,
    timezone: string,
    count = MAX_UPCOMING_SLOT_COUNT,
  ): string[] {
    const localAnchor = toZonedTime(anchorDate, timezone);
    return Array.from({ length: count }, (_, index) =>
      format(addDays(localAnchor, (index + 1) * 7), 'yyyy-MM-dd'),
    );
  }

  /**
   * Returns the number of future weekly occurrences after `anchorDate` that
   * still fall inside the studio's booking window
   * (`now + bookingWindowWeeks * 7 days`), capped at the UI default of
   * `MAX_UPCOMING_SLOT_COUNT`. Returns 0 when the anchor sits at or beyond
   * the window edge.
   */
  private computeUpcomingSlotCount(
    anchorDate: Date,
    bookingWindowWeeks: number,
  ): number {
    if (bookingWindowWeeks <= 0) {
      return 0;
    }

    const bookingWindowEnd = addDays(new Date(), bookingWindowWeeks * 7);
    const remainingWeeks = differenceInWeeks(bookingWindowEnd, anchorDate);

    return Math.max(0, Math.min(MAX_UPCOMING_SLOT_COUNT, remainingWeeks));
  }

  @LogExecutionTime()
  async getUpcomingSlots(bookingId: string, userId: string) {
    const bookingData = await this.getClassByBookingId(bookingId);
    if (!bookingData) {
      throw new NotFoundException('Booking not found');
    }

    const { class: bookedClass, studio } = bookingData;
    const studioId = studio.id;
    const startTime = bookedClass.start_time;
    const classTypeId = bookedClass.class_type_id;

    // Cap the lookahead at the studio's booking window so we never surface
    // a weekly slot the user couldn't book through the normal timetable.
    const slotCount = this.computeUpcomingSlotCount(
      bookedClass.start_date,
      studio.booking_settings?.time_table_weeks ?? 0,
    );

    if (slotCount === 0) {
      return [];
    }

    const targetDates = this.getNextWeeklyDates(
      bookedClass.start_date,
      studio.timezone,
      slotCount,
    );

    const dateValues = Prisma.join(
      targetDates.map((date) => Prisma.sql`(${date}::DATE)`),
      ', ',
    );

    const datesCte = Prisma.sql`
      WITH dates AS (
        SELECT v.class_date::DATE AS class_date,
               UPPER(TO_CHAR(v.class_date::DATE, 'FMDAY')) AS day_name
        FROM (
          VALUES ${dateValues}
        ) AS v(class_date)
      )
    `;

    const classFilter = Prisma.sql`
      AND CTE.start_time = ${startTime}
      AND CTE.class_type_id = ${classTypeId}
    `;

    const queryString = this.buildDatedClassTemplateQuery(
      studioId,
      studio.timezone,
      datesCte,
      classFilter,
    );

    const classTemplateList =
      await this.prismaService.$queryRaw<ClassTemplateRow[]>(queryString);

    if (classTemplateList.length === 0) {
      return [];
    }

    const firstDate = fromZonedTime(
      `${targetDates[0]}T00:00:00.000`,
      studio.timezone,
    );
    const lastDate = fromZonedTime(
      `${targetDates[targetDates.length - 1]}T23:59:59.999`,
      studio.timezone,
    );

    const classTemplateIds = [
      ...new Set(classTemplateList.map((t) => t.class_id)),
    ];
    const classInstances = await this.getClassInstances(
      classTemplateIds,
      firstDate,
      lastDate,
    );

    const classes = this.overlayClassInstances(
      classTemplateList,
      classInstances,
      studio.timezone,
    );

    return this.enrichWithAvailability(classes, userId);
  }

  async enrichWithAvailability(
    classes: ClassEntry[],
    userId: string,
  ): Promise<EnrichedClassEntry[]> {
    const candidateClassIds = classes
      .map((c) => c.class_instance_id)
      .filter(Boolean);

    const [subscription, userBookings, pendingInvoices] = await Promise.all([
      this.subscriptionRepository.getSubscriptionByUserId(userId),
      candidateClassIds.length > 0
        ? this.prismaService.booking.findMany({
            where: {
              user_id: userId,
              deleted_at: null,
              class_id: { in: candidateClassIds },
            },
            select: { class_id: true },
          })
        : Promise.resolve([]),
      this.prismaService.invoice.count({
        where: {
          user_id: userId,
          status: 'payment_due',
          subscription_id: { not: null },
        },
      }),
    ]);

    if (!subscription) {
      return [];
    }

    const bookedClassIds = new Set(userBookings.map((b) => b.class_id));

    const subscriptionCanceled =
      subscription.status === SubscriptionStatus.CANCELED;
    const hasPendingChanges =
      (subscription.scheduled_changes?.length ?? 0) > 0;
    const hasOutstandingPayments = pendingInvoices > 0;

    const isNonRenewingOrScheduledCancel = [
      SubscriptionStatus.NON_RENEWING,
      SubscriptionStatus.SCHEDULED_CANCEL,
    ].includes(subscription.status);

    const now = new Date();

    return classes
      .map((cls): EnrichedClassEntry | null => {
        let unbookableReason: UnbookableReason | null = null;
        const classDate = new Date(cls.start_date);
        const classInstanceId = cls.class_instance_id ?? null;
        const isAlreadyBooked = classInstanceId
          ? bookedClassIds.has(classInstanceId)
          : false;

        if (classDate < now) {
          unbookableReason = 'past_class';
        } else if (
          subscription.pause_date &&
          subscription.resume_date &&
          isWithinInterval(classDate, {
            start: subscription.pause_date,
            end: subscription.resume_date,
          })
        ) {
          unbookableReason = 'subscription_paused';
        } else if (subscriptionCanceled) {
          unbookableReason = 'subscription_canceled';
        } else if (
          isNonRenewingOrScheduledCancel &&
          subscription.end_date &&
          isAfter(classDate, new Date(subscription.end_date))
        ) {
          unbookableReason = 'subscription_ended';
        } else if (hasPendingChanges) {
          unbookableReason = 'pending_changes';
        } else if (hasOutstandingPayments) {
          unbookableReason = 'outstanding_payments';
        } else if (isAlreadyBooked) {
          unbookableReason = 'already_booked';
        } else if (cls.is_class_full) {
          // Treat any full class as unbookable here, even if its waitlist
          // still has capacity. `getUpcomingSlots` should only surface slots
          // the user can book directly; waitlist-only slots are filtered out.
          unbookableReason = 'class_full';
        }

        const bookable = unbookableReason === null;

        if (!bookable && !isAlreadyBooked) {
          return null;
        }

        return {
          ...cls,
          class_instance_id: classInstanceId,
          is_already_booked: isAlreadyBooked,
          bookable,
          unbookable_reason: unbookableReason,
        };
      })
      .filter((item): item is EnrichedClassEntry => !!item);
  }

  async getClassByBookingId(bookingId: string) {
    const booking = await this.prismaService.booking.findUnique({
      where: { id: bookingId },
      select: {
        class: {
          select: {
            id: true,
            start_time: true,
            end_time: true,
            start_date: true,
            end_date: true,
            class_size: true,
            is_deleted: true,
            class_template_id: true,
            class_type_id: true,
            class_type: {
              select: {
                id: true,
                name: true,
                description: true,
                image_url: true,
                class_level: {
                  select: {
                    name: true,
                  },
                },
              },
            },
            class_template: {
              select: {
                week_day: true,
                schedule_id: true,
                is_peak_class: true,
              },
            },
            bookings: {
              where: { deleted_at: null },
              select: { id: true },
            },
          },
        },
        studio: {
          select: {
            id: true,
            name: true,
            city: true,
            timezone: true,
            booking_settings: {
              select: {
                is_wait_list_enabled: true,
                wait_list_spaces: true,
                time_table_weeks: true,
                is_late_cancellation_charged: true,
                is_no_show_charged: true,
                cancel_limit: true,
              },
            },
          },
        },
      },
    });

    if (!booking) {
      return null;
    }

    const classData = booking.class;
    const studioData = booking.studio;
    const bookedSlots = classData.bookings.length;
    const waitlistSeats = studioData.booking_settings?.wait_list_spaces ?? 0;

    // Transform to flat structure matching getOfferedClass format
    const transformedData = {
      class_id: classData.id,
      start_time: classData.start_time,
      end_time: classData.end_time,
      start_date: classData.start_date,
      end_date: classData.end_date,
      class_size: classData.class_size,
      is_deleted: classData.is_deleted,
      class_template_id: classData.class_template_id,
      schedule_id: classData.class_template?.schedule_id ?? null,
      week_day: classData.class_template?.week_day ?? null,
      is_peak_class: classData.class_template?.is_peak_class ?? false,
      class_type_id: classData.class_type?.id ?? null,
      name: classData.class_type?.name ?? null,
      description: classData.class_type?.description ?? null,
      image_url: classData.class_type?.image_url ?? null,
      class_level: classData.class_type?.class_level?.name ?? null,
      booked_slots: bookedSlots,
      is_class_full: bookedSlots >= classData.class_size,
      is_waitlist_full: bookedSlots >= classData.class_size + waitlistSeats,
      instance: true,
      waitlist_seats: waitlistSeats,
      is_wait_list_enabled:
        studioData.booking_settings?.is_wait_list_enabled ?? false,
    };

    return {
      class: transformedData,
      studio: {
        id: studioData.id,
        name: studioData.name,
        city: studioData.city,
        timezone: studioData.timezone,
        booking_settings: studioData.booking_settings,
      },
    };
  }
}
