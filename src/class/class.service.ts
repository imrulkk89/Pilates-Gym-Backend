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
  ) {
    const classList = await this.prismaService.classOffer.findMany({
      where: {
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
      },
      include: {
        class_type: true,
      },
    });
    return classList;
  }
}
