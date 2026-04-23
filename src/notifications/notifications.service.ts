import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Notification } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { NullableType } from 'src/common/types';
import { PrismaService } from 'src/prisma/prisma.service';
import { PushService } from 'src/push/push.service';
import { NotificationDto } from './dto/notificaton.dto';

@Injectable()
export class NotificationsService {
  constructor(
    private prismaService: PrismaService,
    private pushService: PushService,
  ) {}

  findByUserId(
    userId: string,
    options: { limit?: number; isRead?: boolean },
  ): Promise<Notification[]> {
    const query: any = {
      where: {
        user_id: userId,
      },
      orderBy: {
        created_at: 'desc',
      },
    };

    if (options.limit) query.take = options.limit;
    if (options.isRead !== null && options.isRead !== undefined) {
      query.where.is_read = options.isRead;
    }

    return this.prismaService.notification.findMany(query);
  }

  async markAsRead(
    userId: string,
    notificationId: string,
  ): Promise<Notification> {
    const notification = await this.prismaService.notification.findUnique({
      where: { id: notificationId },
    });

    if (userId !== notification.user_id) {
      throw new HttpException(
        'Unable to mark the notification as read! Reason: Incorrect user',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    return this.prismaService.notification.update({
      where: {
        id: notificationId,
      },
      data: {
        is_read: true,
      },
    });
  }

  async create(
    notification: NotificationDto,
  ): Promise<NullableType<Notification>> {
    try {
      const newNotification = await this.prismaService.notification.create({
        data: notification,
      });

      await this.pushService.sendToUser(newNotification);

      return newNotification;
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('NotificationsService.create');
        Sentry.captureException(error);
      });

      console.log('Failed to create notification: ', error);

      throw error;
    }
  }
}
