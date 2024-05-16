import { Injectable } from '@nestjs/common';
import { Prisma, WeekDay } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { formatDateToStr } from 'src/helpers/datetime';

@Injectable()
export class ClassService {
  constructor(private readonly prismaService: PrismaService) {}

  async getOfferedClass(
    studioId: string,
    weekDay: WeekDay,
    selected_date: Date,
    filters: string[],
  ) {
    const formattedDate = formatDateToStr(selected_date);

    const queryString: Prisma.Sql = Prisma.sql`
              SELECT
                BS.class_size AS seats,
                BS.wait_list_spaces AS waitlist_seats,
                BS.is_wait_list_enabled,
                CO.id AS class_offer_id,
                CO.schedule_id AS schedule_id,
                CO.week_day AS week_day,
                CO.start_time AS start_time,
                CO.end_time AS end_time,
                CO.is_peak_class AS is_peak_class,
                CT.id AS class_type_id,
                CT.name AS name,
                CT.description AS description,
                CT.image_url AS image_url,
                CAST (
                  COALESCE(
                    (
                      SELECT COUNT(*)
                      FROM public."Booking" AS BK
                      WHERE BK.class_offer_id = CO.id 
                        AND BK.studio_id = ${studioId}
                        AND CAST(BK.date AS DATE) = ${formattedDate}::DATE
                    ),
                    0
                  ) AS INTEGER
                ) AS booked_slots
              FROM
                public."ClassOffer" AS CO
              JOIN
                public."Schedule" AS SCH ON CO.schedule_id = SCH.id
              JOIN
                public."ClassType" AS CT ON CO.class_type_id = CT.id
              JOIN
                public."BookingSettings" AS BS ON BS.studio_id = SCH.studio_id
              WHERE
                SCH.studio_id = ${studioId}
                AND SCH.start_date <= ${selected_date}
                AND (SCH.end_date >= ${selected_date} OR SCH.end_date IS NULL)
                AND CO.week_day = ${weekDay}::public."WeekDay"
                ${filters.length > 0 ? Prisma.sql`AND CO.class_type_id IN (${Prisma.join(filters, ',')})` : Prisma.empty}
              ORDER BY
                SCH.start_date, CO.start_time;
            `;

    const classList: any[] = await this.prismaService.$queryRaw(queryString);

    const classListWithCapacity = classList.map((classItem) => {
      const capacityOptions = {
        is_class_full: classItem.booked_slots >= classItem.seats,
        is_waitlist_full:
          classItem.booked_slots >= classItem.seats + classItem.waitlist_seats,
      };

      return { ...classItem, ...capacityOptions };
    });

    return classListWithCapacity;
  }

  async getClassTypes() {
    const classTypes = await this.prismaService.classType.findMany();

    return classTypes;
  }
}
