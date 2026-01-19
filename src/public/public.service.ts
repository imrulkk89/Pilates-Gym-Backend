import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class PublicService {
  constructor(private readonly prismaService: PrismaService) {}

  /**
   * Get the default schedule template for public display on the /classes page.
   * Returns the template marked as is_default = true.
   * Throws NotFoundException if no default template is set.
   */
  async getDefaultScheduleTemplate() {
    const template = await this.prismaService.scheduleTemplate.findFirst({
      where: {
        is_default: true,
        is_archived: false,
      },
      include: {
        classes: {
          include: {
            class_type: {
              include: {
                class_level: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
          orderBy: [{ week_day: 'asc' }, { start_time: 'asc' }],
        },
      },
    });

    if (!template) {
      throw new NotFoundException('No default schedule template found');
    }

    return {
      id: template.id,
      name: template.name,
      is_default: template.is_default,
      created_at: template.created_at,
      updated_at: template.updated_at,
      classes: template.classes.map((scheduleClass) => ({
        id: scheduleClass.id,
        week_day: scheduleClass.week_day,
        start_time: scheduleClass.start_time,
        end_time: scheduleClass.end_time,
        is_peak_class: scheduleClass.is_peak_class,
        class_type: {
          id: scheduleClass.class_type.id,
          name: scheduleClass.class_type.name,
          description: scheduleClass.class_type.description,
          image_url: scheduleClass.class_type.image_url,
          class_level: scheduleClass.class_type.class_level?.name || null,
        },
      })),
    };
  }

  /**
   * Get the ongoing class schedule for a specific studio.
   * Can lookup by studio ID or CMS page slug.
   */
  async getStudioOngoingSchedule(studioId?: string, slug?: string) {
    if (!studioId && !slug) {
      throw new BadRequestException('Studio ID or slug is required');
    }

    const now = new Date();

    // Find the studio with its ongoing schedule in a single query
    const studio = await this.prismaService.homeStudio.findFirst({
      where: studioId ? { id: studioId } : { cms_page_slug: slug },
      select: {
        id: true,
        name: true,
        city: true,
        timezone: true,
        schedules: {
          where: {
            start_date: { lte: now },
            OR: [{ end_date: null }, { end_date: { gte: now } }],
          },
          include: {
            classes: {
              include: {
                class_type: {
                  include: {
                    class_level: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
              },
              orderBy: [{ week_day: 'asc' }, { start_time: 'asc' }],
            },
          },
          orderBy: {
            start_date: 'desc',
          },
          take: 1,
        },
      },
    });

    if (!studio) {
      throw new NotFoundException('Studio not found');
    }

    const schedule = studio.schedules[0] || null;

    const studioData = {
      id: studio.id,
      name: studio.name,
      city: studio.city,
      timezone: studio.timezone,
    };

    return {
      studio: studioData,
      schedule: schedule
        ? {
            id: schedule.id,
            name: schedule.name,
            start_date: schedule.start_date,
            end_date: schedule.end_date,
            classes: schedule.classes.map((classTemplate) => ({
              id: classTemplate.id,
              week_day: classTemplate.week_day,
              start_time: classTemplate.start_time,
              end_time: classTemplate.end_time,
              is_peak_class: classTemplate.is_peak_class,
              class_type: {
                id: classTemplate.class_type.id,
                name: classTemplate.class_type.name,
                description: classTemplate.class_type.description,
                image_url: classTemplate.class_type.image_url,
                class_level: classTemplate.class_type.class_level?.name || null,
              },
            })),
          }
        : null,
    };
  }
}
