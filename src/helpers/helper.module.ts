import { Module } from '@nestjs/common';
import { HelperService } from './helper.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { ConfigModule } from '@nestjs/config';
import { SubscriptionUpgradeHelpers } from './subscription/upgrade/subscription-upgrade.helpers';

@Module({
  providers: [HelperService, SubscriptionUpgradeHelpers],
  imports: [ChargebeeModule, ConfigModule],
  exports: [HelperService, SubscriptionUpgradeHelpers],
})
export class HelperModule {}
