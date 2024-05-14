import { Injectable } from '@nestjs/common';
import { WeekDay } from '@prisma/client';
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
    const query: any = {
      schedule: {
        studio_id: studioId,
        start_date: {
          lte: selected_date,
        },
        OR: [
          {
            end_date: {
              gte: selected_date,
            },
          },
          {
            // Captures schedules with no end date
            end_date: {
              equals: null,
            },
          },
        ],
      },
      week_day: weekDay,
    };

    if (filters?.length) {
      query.class_type_id = { in: filters };
    }

    const classList = await this.prismaService.classOffer.findMany({
      where: query,
      include: {
        class_type: true,
      },
    });
    return classList;
  }

  async getClassTypes() {
    const classTypes = await this.prismaService.classType.findMany();

    return classTypes;
  }
}
