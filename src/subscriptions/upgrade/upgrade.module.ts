import { Module } from '@nestjs/common';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { UpgradeService } from './upgrade.service';
import { SubscriptionRepository } from '../repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from '../repository/subscription.repository.interface';

@Module({
  providers: [
    UpgradeService,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [PrismaModule, ChargebeeModule],
  exports: [UpgradeService],
})
export class UpgradeModule {}
