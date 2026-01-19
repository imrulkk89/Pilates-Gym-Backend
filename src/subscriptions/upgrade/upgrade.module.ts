import { forwardRef, Module } from '@nestjs/common';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { HelperModule } from 'src/helpers/helper.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { SubscriptionRepository } from '../repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from '../repository/subscription.repository.interface';
import { SubscriptionsModule } from '../subscriptions.module';
import { AllAccessHandler } from './handler/all-access.handler';
import { AnalyticsHandler } from './handler/analytics.handler';
import { AnnualSubscriptionCreditRenewHandler } from './handler/annual-subscription-credit-renew.handler';
import { CouponDatabaseHandler } from './handler/coupon-database.handler';
import { CreditUpgradeHandler } from './handler/credit-upgrade.handler';
import { EmailHandler } from './handler/email.handler';
import { EstimateChargeHandler } from './handler/estimate-charge.handler';
import { FutureSubscriptionDatabaseUpdateHandler } from './handler/future-subscription-database-update.handler';
import { InstantAnnualUpgradeChargebeeHandler } from './handler/instant-annual-upgrade-chargebee.handler';
import { InstantUpgradeChargebeeHandler } from './handler/instant-upgrade-chargebee.handler';
import { InstantUpgradeRenewalDateHandler } from './handler/instant-upgrade-renewal-date.handler';
import { ScheduledAnnualUpgradeChargebeeHandler } from './handler/scheduled-annual-upgrade-chargebee.handler';
import { ScheduledUpgradeChargebeeHandler } from './handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from './handler/scheduled-upgrade-database.handler';
import { UpdateDatabaseHandler } from './handler/update-database.handler';
import { UpgradeService } from './upgrade.service';

@Module({
  providers: [
    UpgradeService,
    ScheduledUpgradeChargebeeHandler,
    InstantUpgradeChargebeeHandler,
    InstantAnnualUpgradeChargebeeHandler,
    InstantUpgradeRenewalDateHandler,
    ScheduledUpgradeDatabaseHandler,
    CreditUpgradeHandler,
    UpdateDatabaseHandler,
    AnnualSubscriptionCreditRenewHandler,
    ScheduledAnnualUpgradeChargebeeHandler,
    EmailHandler,
    AnalyticsHandler,
    AllAccessHandler,
    FutureSubscriptionDatabaseUpdateHandler,
    EstimateChargeHandler,
    CouponDatabaseHandler,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [
    PrismaModule,
    forwardRef(() => SubscriptionsModule),
    ChargebeeModule,
    InvoiceModule,
    CreditHistoryModule,
    HelperModule,
    SchedulerModule,
    SocketlabsModule,
    AnalyticsModule,
    KisiModule,
  ],
  exports: [UpgradeService],
})
export class UpgradeModule {}
