import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PauseService } from './pause.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { PauseRepository } from './repository/pause.repository';
import { RenewalDateHandler } from './handler/renewal-date.handler';
import { PauseSubscriptionHandler } from './handler/pause-subscription.handler';
import { AnalyticsHandler } from './handler/analytics.handler';
import { UpdateSubscriptionHandler } from './handler/update-subscription.handler';
import { RevokeDoorAccessHandler } from './handler/revoke-door-access.handler';
import { CancelScheduledClassHandler } from './handler/cancel-scheduled-class.handler';
import { BookingModule } from 'src/booking/booking.module';
import { PauseAllowedGuard } from './guards/pause-allowed.guard';
import { UnpauseSubscriptionHandler } from './handler/unpause-subscription.handler';
import { UnpauseRenewalDateHandler } from './handler/unpause-renewal-date.handler';
import { AllowDoorAccessHandler } from './handler/allow-door-access.handler';
import { UnpauseAnalyticsHandler } from './handler/unpause-analytics.handler';
import { UnpauseUpdateSubscriptionHandler } from './handler/unpause-update-subscription.handler';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { EmailHandler } from './handler/email.handler';
import { ScheduledPauseUpdateSubscriptionHandler } from './handler/schedule-pause-update-subscription.handler';
import { ScheduledUnPauseUpdateSubscriptionHandler } from './handler/schedule-unpause-update-subscription.handler';
import { HelperModule } from 'src/helpers/helper.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { PaymentOutstandingEmailHandler } from './handler/payment-outstanding-email.handler';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from '../repository/subscription.repository.interface';
import { SubscriptionRepository } from '../repository/subscription.repository';
import { UnPauseAllowedGuard } from './guards/unpause-allowed.guard';
import { ScheduledPauseAdjustDateHandler } from './handler/schedule-pause-adjust-date.handler';
import { WebhookPauseAdjustDateHandler } from './handler/webhook-pause-adjust-date.handler';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { VerkadaModule } from 'src/verkada/verkada.module';

@Module({
  providers: [
    PauseService,
    PauseRepository,
    RenewalDateHandler,
    PauseSubscriptionHandler,
    RevokeDoorAccessHandler,
    UpdateSubscriptionHandler,
    CancelScheduledClassHandler,
    AnalyticsHandler,
    PauseAllowedGuard,
    UnpauseSubscriptionHandler,
    UnpauseRenewalDateHandler,
    AllowDoorAccessHandler,
    UnpauseAnalyticsHandler,
    UnpauseUpdateSubscriptionHandler,
    EmailHandler,
    ScheduledPauseUpdateSubscriptionHandler,
    ScheduledUnPauseUpdateSubscriptionHandler,
    ScheduledPauseAdjustDateHandler,
    WebhookPauseAdjustDateHandler,
    PaymentOutstandingEmailHandler,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
    UnPauseAllowedGuard,
  ],
  imports: [
    PrismaModule,
    ChargebeeModule,
    AnalyticsModule,
    KisiModule,
    VerkadaModule,
    BookingModule,
    ConfigModule,
    SocketlabsModule,
    HelperModule,
    InvoiceModule,
    SchedulerModule,
  ],
  exports: [PauseService, PauseAllowedGuard, PauseRepository],
})
export class PauseModule {}
