import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { StreakService } from './streak.service';

export interface FirstNotifyJobData {
  userId: string;
  studioId: string;
}

export interface SecondNotifyJobData {
  userId: string;
  userStreakId: string;
  studioId: string;
}

@Injectable()
@Processor('streak-notifications')
export class StreakNotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(StreakNotificationProcessor.name);

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly prisma: PrismaService,
    private readonly streakService: StreakService,
  ) {
    super();
  }

  async process(
    job: Job<FirstNotifyJobData | SecondNotifyJobData>,
  ): Promise<void> {
    if (job.name === 'first-notify') {
      await this.handleFirstNotify(job as Job<FirstNotifyJobData>);
    } else if (job.name === 'second-notify') {
      await this.handleSecondNotify(job as Job<SecondNotifyJobData>);
    } else {
      this.logger.warn(
        `Unrecognized job name on streak-notifications queue: ${job.name}`,
      );
      throw new Error(
        `Unknown job name on streak-notifications queue: ${job.name}`,
      );
    }
  }

  /**
   * Sends the first "don't lose your streak" push and stamps first_notified_at.
   *
   * Atomic claim (done before sending):
   *  - only claims when user is still at risk AND first_notified_at is null
   *  - prevents duplicate sends under retries/concurrency
   *
   * Claim rollback:
   *  - if the send fails the claim timestamp is cleared so BullMQ retries
   *    can still deliver the notification rather than silently dropping it
   */
  private async handleFirstNotify(job: Job<FirstNotifyJobData>): Promise<void> {
    const { userId, studioId } = job.data;

    if (!studioId) {
      this.logger.warn(
        `first-notify job missing studioId for user ${userId}; continuing without booking-week suppression`,
      );
    } else if (
      await this.streakService.userHasScheduledBookingThisWeek(userId, studioId)
    ) {
      this.logger.debug(
        `Skipping first-notify for user ${userId} — has a booking this week at studio ${studioId}`,
      );
      return;
    }

    const claimTimestamp = new Date();

    const claimed = await this.prisma.userStreak.updateMany({
      where: {
        user_id: userId,
        is_at_risk: true,
        first_notified_at: null,
      },
      data: { first_notified_at: claimTimestamp },
    });

    if (claimed.count === 0) {
      this.logger.debug(
        `Skipping first-notify for user ${userId} — no longer at risk or already notified`,
      );
      return;
    }

    try {
      await this.notificationsService.create({
        user_id: userId,
        title: "Don't lose your streak!",
        description: 'Book a class to keep your run going.',
      });
    } catch (error) {
      await this.prisma.userStreak.updateMany({
        where: { user_id: userId, first_notified_at: claimTimestamp },
        data: { first_notified_at: null },
      });
      throw error;
    }

    this.logger.log(`First-notify sent for user ${userId}`);
  }

  /**
   * Stamps second_notified_at and sends the second "streak about to end" push.
   *
   * Atomic claim (done before sending):
   *  - only claims when the specific UserStreak row is still at risk AND second_notified_at is null
   *  - prevents duplicate sends under retries/concurrency
   *
   * Claim rollback:
   *  - if the send fails the claim timestamp is cleared so BullMQ retries
   *    can still deliver the notification rather than silently dropping it
   */
  private async handleSecondNotify(
    job: Job<SecondNotifyJobData>,
  ): Promise<void> {
    const { userId, userStreakId, studioId } = job.data;

    if (!studioId) {
      this.logger.warn(
        `second-notify job missing studioId for user ${userId}; continuing without booking-week suppression`,
      );
    } else if (
      await this.streakService.userHasScheduledBookingThisWeek(userId, studioId)
    ) {
      this.logger.debug(
        `Skipping second-notify for user ${userId} — has a booking this week at studio ${studioId}`,
      );
      return;
    }

    const claimTimestamp = new Date();

    const claimed = await this.prisma.userStreak.updateMany({
      where: {
        id: userStreakId,
        is_at_risk: true,
        second_notified_at: null,
      },
      data: { second_notified_at: claimTimestamp },
    });

    if (claimed.count === 0) {
      this.logger.debug(
        `Skipping second-notify for user ${userId} — no longer at risk or already notified`,
      );
      return;
    }

    try {
      await this.notificationsService.create({
        user_id: userId,
        title: 'Your streak is about to end!',
        description: 'Book a class now to keep your streak going.',
      });
    } catch (error) {
      await this.prisma.userStreak.updateMany({
        where: { id: userStreakId, second_notified_at: claimTimestamp },
        data: { second_notified_at: null },
      });
      throw error;
    }

    this.logger.log(`Second-notify sent for user ${userId}`);
  }
}
