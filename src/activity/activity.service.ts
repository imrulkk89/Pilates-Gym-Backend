import { Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from 'src/prisma/prisma.service';
import { ActivityType } from './types/activityTypes';

@Injectable()
export class ActivityService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(activity: any): Promise<any> {
    try {
      await this.prismaService.activity.create({
        data: activity,
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Create activity')
        .captureException(error);

      console.log('Failed to create activity: ', error);
    }
  }

  async findByEventId(eventId: string): Promise<any> {
    try {
      await this.prismaService.activity.findFirst({
        where: { event_id: eventId },
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Find activity')
        .captureException(error);

      console.log('Failed to find activity by event id: ', error);
    }
  }

  async update(id: string, update: any): Promise<any> {
    try {
      await this.prismaService.activity.update({
        where: { id },
        data: update,
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Update activity')
        .captureException(error);

      console.log('Failed to update activity: ', error);
    }
  }

  async hasUserAttendedAnyClass(userId: string): Promise<boolean> {
    try {
      const attendedBookingsCount = await this.prismaService.activity.count({
        where: { user_id: userId, type: ActivityType.BOOKING_ATTENDED },
      });

      return attendedBookingsCount > 0;
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('User class attendance check')
        .captureException(error);

      console.log('Failed to check if user has attended class: ', error);
    }
  }
}
