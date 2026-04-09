import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';

interface FirstNotifyJobData {
  userId: string;
}

@Injectable()
@Processor('streak-notifications')
export class StreakNotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(StreakNotificationProcessor.name);

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<FirstNotifyJobData>): Promise<void> {
    if (job.name === 'first-notify') {
      await this.handleFirstNotify(job);
    }
  }

  /**
   * Sends the first "don't lose your streak" push and stamps first_notified_at.
   *
   * Idempotency guards (checked before sending):
   *  - user no longer at risk  → attended between enqueue and now, skip.
   *  - first_notified_at set   → duplicate job (e.g. after server restart), skip.
   *
   * BullMQ retries on failure so the push service having a transient error won't
   * lose the notification.
   */
  private async handleFirstNotify(job: Job<FirstNotifyJobData>): Promise<void> {
    const { userId } = job.data;

    const userStreak = await this.prisma.userStreak.findUnique({
      where: { user_id: userId },
    });

    if (!userStreak?.is_at_risk || userStreak.first_notified_at !== null) {
      this.logger.debug(
        `Skipping first-notify for user ${userId} — no longer at risk or already notified`,
      );
      return;
    }

    await this.notificationsService.create({
      user_id: userId,
      title: "Don't lose your streak!",
      description: 'Book a class to keep your run going.',
    });

    await this.prisma.userStreak.update({
      where: { user_id: userId },
      data: { first_notified_at: new Date() },
    });

    this.logger.log(`First-notify sent for user ${userId}`);
  }
}
