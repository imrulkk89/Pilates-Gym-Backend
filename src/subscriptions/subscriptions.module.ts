import { Module } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SubscriptionsController } from './subscriptions.controller';
import { PauseModule } from './pause/pause.module';
import { PauseStatusGuard } from './pause/guards/pause-status.guard';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { JwtModule } from '@nestjs/jwt';

@Module({
  providers: [SubscriptionsService, PauseStatusGuard, JwtOrTokenAuthGuard],
  imports: [
    PrismaModule,
    ChargebeeModule,
    AnalyticsModule,
    KisiModule,
    InvoiceModule,
    PauseModule,
    JwtModule,
  ],
  exports: [SubscriptionsService],
  controllers: [SubscriptionsController],
})
export class SubscriptionsModule {}
