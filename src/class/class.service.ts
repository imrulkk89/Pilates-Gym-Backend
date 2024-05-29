import { Injectable } from '@nestjs/common';
import { ClassTemplate, Prisma, WeekDay } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { format } from 'date-fns';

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
                CT.image_url AS image_url,
                CAST (
                  COALESCE(
                    (
                      SELECT COUNT(*)
                      FROM public."Booking" AS BK
                      WHERE BK.class_id = CTE.id 
                        AND BK.studio_id = ${studioId}
                        AND CAST(BK.date AS DATE) = ${formattedDate}::DATE
                    ),
                    0
                  ) AS INTEGER
                ) AS booked_slots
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

    const classListWithCapacity = await Promise.all(
      classTemplateList.map(async (classTemplate) => {
        const classInstance = await this.getClassInstance(
          classTemplate,
          formattedDate,
        );

        const capacityOptions = {
          is_class_full: classInstance.booked_slots >= classInstance.class_size,
          is_waitlist_full:
            classInstance.booked_slots >=
            classInstance.class_size + classTemplate.waitlist_seats,
        };

        if (classInstance) {
          return {
            ...classTemplate,
            ...classInstance,
            ...capacityOptions,
          };
        }

        return { ...classTemplate, ...capacityOptions };
      }),
    );

    return classListWithCapacity;
  }

  async getClassInstance(classTemplate: any, date: string) {
    const queryString: Prisma.Sql = Prisma.sql`
              SELECT
                CI.id AS class_id,
                CI.date AS date,
                CI.start_time AS start_time,
                CI.end_time AS end_time,
                CT.id AS class_type_id,
                CT.name AS name,
                CT.description AS description,
                CT.image_url AS image_url,
                CAST (
                  COALESCE(
                    (
                      SELECT COUNT(*)
                      FROM public."Booking" AS BK
                      WHERE BK.class_id = CI.id 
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
                AND CI.date = ${date}
              LIMIT 1
            `;

    const classInstances: any = await this.prismaService.$queryRaw(queryString);

    if (classInstances.length) {
      return classInstances[0];
    }

    await this.prismaService.classInstance.create({
      data: {
        class_template_id: classTemplate.class_id,
        class_type_id: classTemplate.class_type_id,
        date: date,
        start_time: classTemplate.start_time,
        end_time: classTemplate.end_time,
        class_size: classTemplate.seats,
      },
    });

    return this.getClassInstance(classTemplate, date);
  }

  async getClassTypes() {
    const classTypes = await this.prismaService.classType.findMany();

    return classTypes;
  }
}
