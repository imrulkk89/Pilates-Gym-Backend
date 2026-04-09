import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { StreakService } from './streak.service';

/** Number of second-notify jobs to send per concurrent batch. */
const SECOND_NOTIFY_CHUNK_SIZE = 100;

@Injectable()
export class StreakCronService {
  private readonly logger = new Logger(StreakCronService.name);

  /**
   * In-memory idempotency guard.
   * Key format: `${studioId}:mon` or `${studioId}:thu`.
   * Value: ISO date string of the last local day the branch ran (e.g. "2030-01-07").
   * Bounded to 2 × number-of-studios entries regardless of how long the server runs.
   */
  private readonly lastRun = new Map<string, string>();

  constructor(
    private readonly streakService: StreakService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @InjectQueue('streak-notifications') private readonly notifyQueue: Queue,
  ) {}

  /**
   * Tick cron — wakes up on STREAK_CRON_TICK schedule (default: every minute).
   * Each tick iterates all HomeStudios and, if the studio's local time falls in
   * the Monday 00:05 or Thursday 00:05 window (1-minute precision), runs the
   * corresponding streak job for that studio — but only once per local calendar day
   * per studio (in-memory idempotency so multiple ticks in the same minute are safe).
   */
  @Cron(process.env.STREAK_CRON_TICK ?? '* * * * *')
  async handleStreakTick(): Promise<void> {
    if (!this.isEnabled()) return;

    const studios = await this.prisma.homeStudio.findMany({
      select: { id: true, timezone: true },
    });

    for (const studio of studios) {
      try {
        await this.processStudio(studio.id, studio.timezone ?? 'UTC');
      } catch (err) {
        this.logger.error(
          `Streak tick failed for studio ${studio.id}`,
          err instanceof Error ? err.stack : err,
        );
      }
    }
  }

  private async processStudio(
    studioId: string,
    timezone: string,
  ): Promise<void> {
    const localNow = toZonedTime(new Date(), timezone);
    const dayOfWeek = localNow.getDay(); // 0=Sun  1=Mon  4=Thu
    const hour = localNow.getHours();
    const minute = localNow.getMinutes();
    const localDate = format(localNow, 'yyyy-MM-dd');

    const isMonWindow = dayOfWeek === 1 && hour === 0 && minute === 5;
    const isThuWindow = dayOfWeek === 4 && hour === 0 && minute === 5;

    if (isMonWindow) {
      const key = `${studioId}:mon`;
      if (this.lastRun.get(key) !== localDate) {
        this.lastRun.set(key, localDate);
        await this.runMondayCheck(studioId);
      }
    }

    if (isThuWindow) {
      const key = `${studioId}:thu`;
      if (this.lastRun.get(key) !== localDate) {
        this.lastRun.set(key, localDate);
        await this.runThursdayCheck(studioId);
      }
    }
  }

  /** Marks at-risk users for studioId and enqueues first-notify BullMQ jobs. */
  private async runMondayCheck(studioId: string): Promise<void> {
    this.logger.log(`Monday streak check — studio ${studioId}`);

    const atRiskUsers =
      await this.streakService.processWeeklyStreakCheck(studioId);

    if (atRiskUsers.length === 0) return;

    await this.notifyQueue.addBulk(
      atRiskUsers.map((u) => ({
        name: 'first-notify',
        data: { userId: u.user_id },
        opts: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: true,
          removeOnFail: 1_000,
        },
      })),
    );

    this.logger.log(
      `Enqueued ${atRiskUsers.length} first-notify jobs — studio ${studioId}`,
    );
  }

  /** Sends second push notifications for still-at-risk users and persists second_notified_at. */
  private async runThursdayCheck(studioId: string): Promise<void> {
    this.logger.log(`Thursday second-notify check — studio ${studioId}`);

    const users = await this.streakService.getAtRiskUsers('second', studioId);
    if (users.length === 0) return;

    for (let i = 0; i < users.length; i += SECOND_NOTIFY_CHUNK_SIZE) {
      const chunk = users.slice(i, i + SECOND_NOTIFY_CHUNK_SIZE);

      await Promise.all(
        chunk.map(async (userStreak) => {
          try {
            await this.notificationsService.create({
              user_id: userStreak.user_id,
              title: 'Your streak is about to end!',
              description: 'Book a class now to keep your streak going.',
            });
            await this.prisma.userStreak.update({
              where: { id: userStreak.id },
              data: { second_notified_at: new Date() },
            });
          } catch (err) {
            this.logger.error(
              `Second notify failed for user ${userStreak.user_id}`,
              err instanceof Error ? err.stack : err,
            );
          }
        }),
      );
    }

    this.logger.log(
      `Sent ${users.length} second-notify pushes — studio ${studioId}`,
    );
  }

  private isEnabled(): boolean {
    return (
      this.configService.get<string>('RUN_CRONS')?.toLowerCase() === 'true'
    );
  }
}
