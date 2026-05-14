import { InjectQueue } from '@nestjs/bullmq';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { formatInTimeZone } from 'date-fns-tz';
import { PrismaService } from 'src/prisma/prisma.service';
import type {
  FirstNotifyJobData,
  SecondNotifyJobData,
} from './streak-notification.processor';
import { StreakService } from './streak.service';

const STREAK_CRON_ADVISORY_LOCK_KEY = 'streak-cron-tick-v1';

/**
 * Studio list TTL in ms. Trades a small risk of newly-added studios waiting
 * up to one hour for their first streak window for ~60× fewer DB reads at the
 * default tick frequency.
 */
const STUDIO_CACHE_TTL_MS = 60 * 60 * 1_000; // 1 hour

type CachedStudio = { id: string; timezone: string | null };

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

  /**
   * In-memory cache of HomeStudio rows used by the tick loop.
   * Refreshed every STUDIO_CACHE_TTL_MS to avoid hitting the DB on every tick
   * when the per-tick frequency is high (default `* * * * *`).
   */
  private studioCache: { studios: CachedStudio[]; expiresAt: number } | null =
    null;

  constructor(
    private readonly streakService: StreakService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @InjectQueue('streak-notifications')
    private readonly notifyQueue: Queue<
      FirstNotifyJobData | SecondNotifyJobData
    >,
  ) {}

  /**
   * Tick cron — wakes up on STREAK_CRON_TICK schedule (default: every minute).
   * Each tick iterates all HomeStudios and, if the studio's local time falls in
   * the Monday 00:xx or Thursday 00:xx window (first hour of the day), runs the
   * corresponding streak job for that studio — but only once per local calendar
   * day per studio (in-memory idempotency prevents repeated runs within the window).
   *
   * The first-hour window (rather than a single minute) provides resilience against
   * pod restarts or deploy-time gaps that could otherwise cause a silent weekly miss.
   */
  @Cron(process.env.STREAK_CRON_TICK ?? '* * * * *')
  async handleStreakTick(): Promise<void> {
    if (!this.isEnabled()) return;

    const [lockResult] = await this.prisma.$queryRaw<{ acquired: boolean }[]>`
      SELECT pg_try_advisory_lock(hashtext(${STREAK_CRON_ADVISORY_LOCK_KEY})) AS acquired
    `;
    if (!lockResult?.acquired) {
      this.logger.debug(
        'Skipping streak tick because advisory lock is held by another instance',
      );
      return;
    }

    try {
      const studios = await this.getCachedStudios();
      const tick = new Date();

      for (const studio of studios) {
        if (!studio.timezone) {
          this.logger.error(
            `Studio ${studio.id} has no timezone configured — skipping streak tick`,
          );
          continue;
        }
        try {
          await this.processStudio(studio.id, studio.timezone, tick);
        } catch (err) {
          this.logger.error(
            `Streak tick failed for studio ${studio.id}`,
            err instanceof Error ? err.stack : err,
          );
        }
      }
    } finally {
      await this.prisma.$executeRaw`
        SELECT pg_advisory_unlock(hashtext(${STREAK_CRON_ADVISORY_LOCK_KEY}))
      `;
    }
  }

  private async processStudio(
    studioId: string,
    timezone: string,
    tick: Date,
  ): Promise<void> {
    const dayOfWeek = Number(formatInTimeZone(tick, timezone, 'i')); // 1=Mon ... 4=Thu
    const hour = Number(formatInTimeZone(tick, timezone, 'H'));
    const localDate = formatInTimeZone(tick, timezone, 'yyyy-MM-dd');

    // Match the entire 8th hour (08:00–08:59) on Mon/Thu local time.
    // lastRun idempotency ensures the job runs at most once per studio per day,
    // so widening beyond a single minute is safe and guards against silent misses
    // caused by pod restarts or brief downtime at the exact target minute.
    const isMonWindow = dayOfWeek === 1 && hour === 8;
    const isThuWindow = dayOfWeek === 4 && hour === 8;

    if (isMonWindow) {
      const key = `${studioId}:mon`;
      if (this.lastRun.get(key) !== localDate) {
        await this.runMondayCheck(studioId, timezone);
        this.lastRun.set(key, localDate);
      }
    }

    if (isThuWindow) {
      const key = `${studioId}:thu`;
      if (this.lastRun.get(key) !== localDate) {
        await this.runThursdayCheck(studioId, timezone);
        this.lastRun.set(key, localDate);
      }
    }
  }

  /**
   * Returns the cached studio list, refreshing from the DB when the cache is
   * empty or has expired. Failures bubble up so the caller's outer try/finally
   * can release the advisory lock; a thrown error leaves the previous cache
   * entry untouched.
   */
  private async getCachedStudios(): Promise<CachedStudio[]> {
    const now = Date.now();
    if (this.studioCache && this.studioCache.expiresAt > now) {
      return this.studioCache.studios;
    }

    const studios = await this.prisma.homeStudio.findMany({
      select: { id: true, timezone: true },
    });
    this.studioCache = { studios, expiresAt: now + STUDIO_CACHE_TTL_MS };
    return studios;
  }

  /** Marks at-risk users for studioId and enqueues first-notify BullMQ jobs. */
  private async runMondayCheck(
    studioId: string,
    timezone: string,
  ): Promise<void> {
    this.logger.log(`Monday streak check — studio ${studioId}`);

    const allAtRiskUsers =
      await this.streakService.processWeeklyStreakCheck(studioId);

    const atRiskUsers =
      await this.streakService.filterUsersWithoutBookingThisWeek(
        studioId,
        timezone,
        allAtRiskUsers,
      );

    if (atRiskUsers.length === 0) return;

    await this.notifyQueue.addBulk(
      atRiskUsers.map((u) => ({
        name: 'first-notify',
        data: { userId: u.user_id, studioId, timezone },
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

  /** Enqueues second-notify BullMQ jobs for still-at-risk users. */
  private async runThursdayCheck(
    studioId: string,
    timezone: string,
  ): Promise<void> {
    this.logger.log(`Thursday second-notify check — studio ${studioId}`);

    const allAtRiskUsers = await this.streakService.getAtRiskUsers(studioId);

    const users = await this.streakService.filterUsersWithoutBookingThisWeek(
      studioId,
      timezone,
      allAtRiskUsers,
    );

    if (users.length === 0) return;

    await this.notifyQueue.addBulk(
      users.map((u) => ({
        name: 'second-notify',
        data: { userId: u.user_id, userStreakId: u.id, studioId, timezone },
        opts: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: true,
          removeOnFail: 1_000,
        },
      })),
    );

    this.logger.log(
      `Enqueued ${users.length} second-notify jobs — studio ${studioId}`,
    );
  }

  /**
   * Runs the Monday streak check for every studio immediately, bypassing the
   * time-window guard and in-memory idempotency. Intended for local / staging
   * testing only — the controller that exposes this must block production access.
   *
   * Per-studio failures are logged and do not abort the remaining studios.
   */
  async runMondayCheckAllStudios(): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Not available in production');
    }

    const studios = await this.prisma.homeStudio.findMany({
      select: { id: true, timezone: true },
    });
    for (const studio of studios) {
      if (!studio.timezone) continue;
      try {
        await this.runMondayCheck(studio.id, studio.timezone);
      } catch (err) {
        this.logger.error(
          `Manual Monday streak check failed for studio ${studio.id}`,
          err instanceof Error ? err.stack : err,
        );
      }
    }
  }

  /**
   * Runs the Thursday second-notify check for every studio immediately,
   * bypassing the time-window guard and in-memory idempotency. Intended for
   * local / staging testing only.
   *
   * Per-studio failures are logged and do not abort the remaining studios.
   */
  async runThursdayCheckAllStudios(): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Not available in production');
    }

    const studios = await this.prisma.homeStudio.findMany({
      select: { id: true, timezone: true },
    });

    for (const studio of studios) {
      if (!studio.timezone) continue;
      try {
        await this.runThursdayCheck(studio.id, studio.timezone);
      } catch (err) {
        this.logger.error(
          `Manual Thursday streak check failed for studio ${studio.id}`,
          err instanceof Error ? err.stack : err,
        );
      }
    }
  }

  private isEnabled(): boolean {
    return (
      this.configService.get<string>('RUN_CRONS')?.toLowerCase() === 'true'
    );
  }
}
