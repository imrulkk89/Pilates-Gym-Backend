import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { FeatureFlagModule } from 'src/feature-flag';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { StreakModule } from 'src/streak/streak.module';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
import { SegmentAttendanceSyncProcessor } from './segment-attendance-sync.processor';
import { SEGMENT_ATTENDANCE_QUEUE } from './segment-attendance.constants';

@Module({
  imports: [
    PrismaModule,
    FeatureFlagModule,
    AnalyticsModule,
    StreakModule,
    BullModule.registerQueue({ name: SEGMENT_ATTENDANCE_QUEUE }),
    BullBoardModule.forFeature({
      name: SEGMENT_ATTENDANCE_QUEUE,
      adapter: BullMQAdapter,
    }),
  ],
  controllers: [ActivityController],
  providers: [ActivityService, SegmentAttendanceSyncProcessor],
  exports: [ActivityService],
})
export class ActivityModule {}
