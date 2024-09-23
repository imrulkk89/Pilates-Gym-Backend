import { Module } from '@nestjs/common';
import { PauseService } from './pause.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { PauseRepository } from './repository/pause.repository';
import { PushBackRenewalHandler } from './handler/pushback-renewal.handler';
import { PauseSubscriptionHandler } from './handler/pause-subscription.handler';
import { AnalyticsHandler } from './handler/analytics.handler';
import { UpdateSubscriptionHandler } from './handler/update-subscription.handler';

@Module({
  providers: [
    PauseService,
    PauseRepository,
    PushBackRenewalHandler,
    PauseSubscriptionHandler,
    UpdateSubscriptionHandler,
    AnalyticsHandler,
  ],
  imports: [PrismaModule, ChargebeeModule, AnalyticsModule, KisiModule],
  exports: [PauseService],
})
export class PauseModule {}
