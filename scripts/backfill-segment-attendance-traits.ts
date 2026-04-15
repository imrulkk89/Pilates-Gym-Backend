import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';
import { ActivityService } from 'src/activity/activity.service';
import { SEGMENT_ATTENDANCE_QUEUE } from 'src/activity/segment-attendance.constants';
import { ORIENTATION_CLASS_TYPE_NAME } from 'src/common/constants';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsModule } from 'src/segment/analytics.module';

/**
 * Minimal module: ActivityService + Prisma + Segment, without Bull workers or Redis.
 * The queue token is a no-op; only executeSyncAttendanceSegmentTraits runs in this script.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AnalyticsModule,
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

Sentry.getCurrentScope().setTransactionName(
  'Backfill Segment attendance traits',
);

const DEFAULT_EXCLUDED_CLASS_TYPES = [ORIENTATION_CLASS_TYPE_NAME] as const;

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

  console.log('Loading non-deleted user ids...');
  const users = await prisma.user.findMany({
    where: { deleted_at: null },
    select: { id: true },
  });

  console.log(
    `Backfilling Segment traits (total_attended_classes, attended_classes_this_month) for ${users.length} users, 10 concurrent...`,
  );

  let processed = 0;
  await runBatch(10, users, async (user) => {
    try {
      await activityService.executeSyncAttendanceSegmentTraits(
        user.id,
        DEFAULT_EXCLUDED_CLASS_TYPES,
      );
      processed += 1;
      if (processed % 100 === 0) {
        console.log(`Progress: ${processed}/${users.length}`);
      }
    } catch (error) {
      console.log(`Error for user ${user.id}:`, error);
      Sentry.captureException(error);
    }
  });

  console.log(`Finished processing ${processed} users.`);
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
    Sentry.captureException(e);
    await Sentry.close(2000);
    process.exit(1);
  });
