import { Injectable } from '@nestjs/common';
import { Prisma, WeekDay } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { endOfDay, startOfDay } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';
import { LogExecutionTime } from 'src/decorators/performance.decorator';

@Injectable()
export class ClassService {
  constructor(private readonly prismaService: PrismaService) {}

  @LogExecutionTime()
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

    console.log('LIST: ', classTemplateList);

    const result = await Promise.all(
      classTemplateList.map(async (classTemplate) => {
        const classInstances: any[] = await this.getClassInstances(
          classTemplate,
          startDate,
          endDate,
        );

        if (classInstances.length === 0) {
          return {
            ...classTemplate,
            is_class_full:
              classTemplate.booked_slots >= classTemplate.class_size,
            is_waitlist_full:
              classTemplate.booked_slots >=
              classTemplate.class_size + classTemplate.waitlist_seats,
            instance: false,
          };
        }

        const classInstance = classInstances.find(
          (classInstance) => !classInstance.is_deleted,
        );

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
      }),
    );

    console.log('RESULT: ', result);

    return result.filter((item) => !!item);
  }

  @LogExecutionTime()
  async getClassInstances(classTemplate: any, startDate: Date, endDate: Date) {
    const queryString: Prisma.Sql = Prisma.sql`
              SELECT
                CI.id AS class_id,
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
                AND CI.start_date::DATE >= ${Prisma.sql`${startDate}::DATE`}
                AND CI.end_date::DATE <= ${Prisma.sql`${endDate}::DATE`}
            `;

    const result: any[] = await this.prismaService.$queryRaw(queryString);

    return result;
  }

  async getVisibleClassTypes() {
    return await this.prismaService.classType.findMany({
      where: { is_visible: true },
    });
  }
}
