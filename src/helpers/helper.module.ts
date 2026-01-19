import { Module, forwardRef } from '@nestjs/common';
import { HelperService } from './helper.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { ConfigModule } from '@nestjs/config';
import { SubscriptionHelper } from './subscription/subscription.helper';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';

@Module({
  providers: [
    HelperService,
    SubscriptionHelper,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [
    ChargebeeModule,
    ConfigModule,
    PrismaModule,
    forwardRef(() => SchedulerModule),
  ],
  exports: [HelperService, SubscriptionHelper],
})
export class HelperModule {}
