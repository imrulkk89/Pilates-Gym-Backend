import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Notification } from '@prisma/client';

@Injectable()
export class NotificationsService {
  constructor(private prismaService: PrismaService) {}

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
}
