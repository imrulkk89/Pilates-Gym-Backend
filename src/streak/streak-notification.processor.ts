import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';

export interface FirstNotifyJobData {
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
    if (job.name !== 'first-notify') {
      this.logger.warn(
        `Unrecognized job name on streak-notifications queue: ${job.name}`,
      );
      throw new Error(
        `Unknown job name on streak-notifications queue: ${job.name}`,
      );
    }

    await this.handleFirstNotify(job);
  }

  /**
   * Sends the first "don't lose your streak" push and stamps first_notified_at.
   *
   * Atomic claim (done before sending):
   *  - only claims when user is still at risk AND first_notified_at is null
   *  - prevents duplicate sends under retries/concurrency
   */
  private async handleFirstNotify(job: Job<FirstNotifyJobData>): Promise<void> {
    const { userId } = job.data;

    const claimed = await this.prisma.userStreak.updateMany({
      where: {
        user_id: userId,
        is_at_risk: true,
        first_notified_at: null,
      },
      data: { first_notified_at: new Date() },
    });

    if (claimed.count === 0) {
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

    this.logger.log(`First-notify sent for user ${userId}`);
  }
}
