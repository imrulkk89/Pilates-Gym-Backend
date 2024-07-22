import { Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class ActivityService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(activity: any): Promise<any> {
    try {
      await this.prismaService.activity.create({
        data: activity,
      });
    } catch (error) {
      Sentry.captureException(error);
      console.log('Failed to create activity: ', error);
    }
  }

  async findByEventId(eventId: string): Promise<any> {
    try {
      await this.prismaService.activity.findFirst({
        where: { event_id: eventId },
      });
    } catch (error) {
      Sentry.captureException(error);
      console.log('Failed to find activity: ', error);
    }
  }

  async update(id: string, update: any): Promise<any> {
    try {
      await this.prismaService.activity.update({
        where: { id },
        data: update,
      });
    } catch (error) {
      Sentry.captureException(error);
      console.log('Failed to update activity: ', error);
    }
  }
}
