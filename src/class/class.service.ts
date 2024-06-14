import { Injectable } from '@nestjs/common';
import { Prisma, WeekDay } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { endOfDay, format, startOfDay } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';

@Injectable()
export class ClassService {
  constructor(private readonly prismaService: PrismaService) {}

  async getOfferedClass(
    studioId: string,
    weekDay: WeekDay,
    selected_date: Date,
    filters: string[],
  ) {
    const formattedDate = format(selected_date, 'yyyy-MM-dd');
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
    });

    const queryString: Prisma.Sql = Prisma.sql`
              SELECT
                BS.class_size AS seats,
                BS.wait_list_spaces AS waitlist_seats,
                BS.is_wait_list_enabled,
                CTE.id AS class_id,
                CTE.schedule_id AS schedule_id,
                CTE.week_day AS week_day,
                CTE.start_time AS start_time,
                CTE.end_time AS end_time,
                CTE.is_peak_class AS is_peak_class,
                CT.id AS class_type_id,
                CT.name AS name,
                CT.description AS description,
                CT.image_url AS image_url
              FROM
                public."ClassTemplate" AS CTE
              JOIN
                public."Schedule" AS SCH ON CTE.schedule_id = SCH.id
              JOIN
                public."ClassType" AS CT ON CTE.class_type_id = CT.id
              JOIN
                public."BookingSettings" AS BS ON BS.studio_id = SCH.studio_id
              WHERE
                SCH.studio_id = ${studioId}
                AND SCH.start_date <= ${selected_date}
                AND (SCH.end_date >= ${selected_date} OR SCH.end_date IS NULL)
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

    const classListWithCapacity = await Promise.all(
      classTemplateList.map(async (classTemplate) => {
        const classInstance = await this.getClassInstance(
          classTemplate,
          formattedDate,
          startDate,
          endDate,
        );

        console.log('INSTANCE: ', classInstance?.class_id);

        let capacityOptions = {};

        if (classInstance) {
          capacityOptions = {
            is_class_full:
              classInstance.booked_slots >= classInstance.class_size,
            is_waitlist_full:
              classInstance.booked_slots >=
              classInstance.class_size + classTemplate.waitlist_seats,
          };
        } else {
          capacityOptions = {
            is_class_full: classTemplate.booked_slots >= classTemplate.seats,
            is_waitlist_full:
              classTemplate.booked_slots >=
              classTemplate.seats + classTemplate.waitlist_seats,
          };
        }

        if (classInstance) {
          return {
            ...classTemplate,
            ...classInstance,
            ...capacityOptions,
            class_template_id: classTemplate.class_id,
            instance: true,
          };
        }

        return { ...classTemplate, ...capacityOptions, instance: false };
      }),
    );

    return classListWithCapacity.filter(
      (classWithCapacity) => !classWithCapacity.is_deleted,
    );
  }

  async getClassInstance(
    classTemplate: any,
    date: string,
    startDate?: Date,
    endDate?: Date,
  ) {
    const queryString: Prisma.Sql = Prisma.sql`
              SELECT
                CI.id AS class_id,
                CI.date AS date,
                CI.start_time AS start_time,
                CI.end_time AS end_time,
                CI.end_date AS end_date,
                CI.start_date AS start_date,
                CI.class_size AS class_size,
                CI.is_deleted AS is_deleted,
                CT.id AS class_type_id,
                CT.name AS name,
                CT.description AS description,
                CT.image_url AS image_url,
                CAST (
                  COALESCE(
                    (
                      SELECT COUNT(*)
                      FROM public."Booking" AS BK
                      WHERE BK.class_id = CI.id AND BK.deleted_at IS NULL
                    ),
                    0
                  ) AS INTEGER
                ) AS booked_slots
              FROM
                public."ClassInstance" AS CI
              JOIN
                public."ClassType" AS CT ON CI.class_type_id = CT.id
              WHERE
                CI.class_template_id = ${classTemplate.class_id}
                AND 
                (
                  CASE
                    WHEN CI.start_date IS NOT NULL THEN (
                      CI.start_date::DATE >= ${Prisma.sql`${startDate}::DATE`}
                      AND CI.end_date::DATE <= ${Prisma.sql`${endDate}::DATE`}
                    ) 
                    ELSE CI.date = ${date}
                  END
                )
              LIMIT 1
            `;

    const classInstances: any = await this.prismaService.$queryRaw(queryString);

    if (classInstances.length) {
      return classInstances[0];
    }

    return null;
  }

  async getClassTypes() {
    const classTypes = await this.prismaService.classType.findMany();

    return classTypes;
  }
}
