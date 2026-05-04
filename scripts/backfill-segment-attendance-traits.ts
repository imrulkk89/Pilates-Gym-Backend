import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';
import { ActivityService } from 'src/activity/activity.service';
import { SEGMENT_ATTENDANCE_QUEUE } from 'src/activity/segment-attendance.constants';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { AnalyticsService } from 'src/segment/analytics.service';
import { StreakModule } from 'src/streak/streak.module';

/**
 * Minimal module: ActivityService + Prisma + Segment + Streak, without Bull workers or Redis.
 * The queue token is a no-op; only executeSyncAttendanceSegmentTraitsStrict runs in this script.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AnalyticsModule,
    StreakModule,
  ],
  providers: [
    ActivityService,
    {
      provide: getQueueToken(SEGMENT_ATTENDANCE_QUEUE),
      useValue: {
        add: async () => undefined,
        getJob: async () => null,
        remove: async () => undefined,
      },
    },
  ],
})
class BackfillSegmentAttendanceTraitsModule {}

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,
  tracesSampleRate: 1.0,
});

Sentry.withScope((scope) => {
  scope.setTransactionName('Backfill Segment attendance traits');
});

//const DEFAULT_EXCLUDED_CLASS_TYPES = [ORIENTATION_CLASS_TYPE_NAME] as const;

const runBatch = batchPromises as unknown as (
  batchSize: number,
  arr: { id: string }[],
  fn: (row: { id: string }) => Promise<void>,
) => Promise<unknown>;

async function main() {
  const app = await NestFactory.createApplicationContext(
    BackfillSegmentAttendanceTraitsModule,
    { logger: ['error', 'warn', 'log'] },
  );

  const prisma = app.get(PrismaService);
  const activityService = app.get(ActivityService);
  const analyticsService = app.get(AnalyticsService);

  const PAGE_SIZE = 1000;
  const totalUsers = await prisma.user.count({
    where: { deleted_at: null },
  });

  console.log(
    `Backfilling Segment traits for ${totalUsers} users (cursor pages of ${PAGE_SIZE} ids, 10 concurrent per page)...`,
  );

  let attempted = 0;
  let succeeded = 0;
  let failed = 0;
  let cursor: string | undefined;

  while (true) {
    const users = await prisma.user.findMany({
      where: { deleted_at: null },
      select: { id: true },
      take: PAGE_SIZE,
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    if (users.length === 0) {
      break;
    }

    await runBatch(10, users, async (user) => {
      attempted += 1;
      if (attempted % 100 === 0) {
        console.log(
          `Progress: attempted ${attempted}/${totalUsers} (ok ${succeeded}, failed ${failed})`,
        );
      }
      try {
        await activityService.executeSyncAttendanceSegmentTraits(user.id);
        succeeded += 1;
      } catch (error) {
        failed += 1;
        // Error is already captured to Sentry inside executeSyncAttendanceSegmentTraits.
        console.log(`Error for user ${user.id}:`, error);
      }
    });

    cursor = users[users.length - 1].id;
  }

  console.log(
    `Finished: attempted ${attempted}, succeeded ${succeeded}, failed ${failed}.`,
  );

  // Drain Segment's in-memory queue before tearing down; otherwise process.exit
  // below kills pending batches and no events reach Segment.
  console.log('Flushing Segment events...');
  await analyticsService.closeAndFlush();
  console.log('Segment flush complete.');

  await app.close();
}

main()
  .then(async () => {
    await Sentry.close(2000);
    console.log('End script');
    process.exit(0);
  })
  .catch(async (e) => {
    console.error(e);
    Sentry.withScope((scope) => {
      scope.setTransactionName('Backfill Segment attendance traits');
      Sentry.captureException(e);
    });
    await Sentry.close(2000);
    process.exit(1);
  });
