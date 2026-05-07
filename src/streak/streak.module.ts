import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { StreakCronService } from './streak-cron.service';
import { StreakController } from './streak.controller';
import { StreakNotificationProcessor } from './streak-notification.processor';
import { StreakService } from './streak.service';

@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    NotificationsModule,
    BullModule.registerQueue({ name: 'streak-notifications' }),
    BullBoardModule.forFeature({
      name: 'streak-notifications',
      adapter: BullMQAdapter,
    }),
  ],
  controllers: [StreakController],
  providers: [StreakService, StreakCronService, StreakNotificationProcessor],
  exports: [StreakService],
})
export class StreakModule {}
