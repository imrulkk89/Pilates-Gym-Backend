import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WeekDay } from '@prisma/client';
import { addDays, endOfDay, format, isAfter, startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { ORIENTATION_CLASS_TYPE_NAME } from 'src/common/constants';
import { LogExecutionTime } from 'src/decorators/performance.decorator';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class ClassService {
  constructor(private readonly prismaService: PrismaService) {}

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

    const classTemplateList: any[] =
      await this.prismaService.$queryRaw(queryString);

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
    const classInstancesMap = new Map<string, any[]>();
    classInstances.forEach((instance) => {
      if (!classInstancesMap.has(instance.class_template_id)) {
        classInstancesMap.set(instance.class_template_id, []);
      }
      classInstancesMap.get(instance.class_template_id).push(instance);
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

    const queryString: Prisma.Sql = Prisma.sql`
      WITH dates AS (
        SELECT d::DATE AS class_date,
               UPPER(TO_CHAR(d, 'FMDAY')) AS day_name
        FROM generate_series(${rangeStartDateFormatted}::DATE, ${rangeStartDateFormatted}::DATE + INTERVAL '20 days', '1 day') AS d
      )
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
        (dates.class_date + CTE.start_time::TIME) AT TIME ZONE ${studio.timezone} AS start_date,
        (dates.class_date + CTE.end_time::TIME) AT TIME ZONE ${studio.timezone} AS end_date
      FROM public."ClassTemplate" AS CTE
      JOIN public."Schedule" AS SCH ON CTE.schedule_id = SCH.id
      JOIN public."ClassType" AS CT ON CTE.class_type_id = CT.id
      JOIN public."ClassLevel" AS CL ON CT.class_level_id = CL.id
      JOIN public."BookingSettings" AS BS ON BS.studio_id = SCH.studio_id
      JOIN dates ON dates.day_name = CTE.week_day::TEXT
      WHERE SCH.studio_id = ${studioId}
        AND SCH.start_date <= dates.class_date
        AND (SCH.end_date >= dates.class_date OR SCH.end_date IS NULL)
        AND LOWER(CT.name) = ${ORIENTATION_CLASS_TYPE_NAME.toLowerCase()}
        AND dates.class_date > ${rangeStartDateFormatted}::DATE
      ORDER BY dates.class_date, CTE.start_time;
    `;

    const classTemplateList: any[] =
      await this.prismaService.$queryRaw(queryString);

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

    const classInstancesMap = new Map<string, any>();
    classInstances.forEach((instance) => {
      const dateKey = format(
        toZonedTime(instance.start_date, studio.timezone),
        'yyyy-MM-dd',
      );
      classInstancesMap.set(
        `${instance.class_template_id}_${dateKey}`,
        instance,
      );
    });

    const result = classTemplateList.map((classTemplate) => {
      const templateDateKey = format(
        toZonedTime(classTemplate.start_date, studio.timezone),
        'yyyy-MM-dd',
      );
      const key = `${classTemplate.class_id}_${templateDateKey}`;
      const classInstance = classInstancesMap.get(key);

      if (!classInstance || classInstance.is_deleted) {
        return classInstance?.is_deleted
          ? null
          : {
              ...classTemplate,
              is_class_full:
                classTemplate.booked_slots >= classTemplate.class_size,
              is_waitlist_full:
                classTemplate.booked_slots >=
                classTemplate.class_size + classTemplate.waitlist_seats,
              instance: false,
            };
      }

      return {
        ...classTemplate,
        ...classInstance,
        class_template_id: classTemplate.class_id,
        is_class_full: classInstance.booked_slots >= classInstance.class_size,
        is_waitlist_full:
          classInstance.booked_slots >=
          classInstance.class_size + classTemplate.waitlist_seats,
        instance: true,
      };
    });

    return result.filter((item) => !!item);
  }

  async getVisibleClassTypes() {
    return await this.prismaService.classType.findMany({
      where: { is_visible: true },
    });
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
