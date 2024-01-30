import { Module } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';

@Module({
  providers: [SubscriptionsService],
  imports: [PrismaModule, ChargebeeModule],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
