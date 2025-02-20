import { Module } from '@nestjs/common';
import { HelperService } from './helper.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { ConfigModule } from '@nestjs/config';
import { SubscriptionHelper } from './subscription/subscription.helper';

@Module({
  providers: [HelperService, SubscriptionHelper],
  imports: [ChargebeeModule, ConfigModule],
  exports: [HelperService, SubscriptionHelper],
})
export class HelperModule {}
