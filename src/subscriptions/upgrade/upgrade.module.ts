import { forwardRef, Module } from '@nestjs/common';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { UpgradeService } from './upgrade.service';
import { SubscriptionRepository } from '../repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from '../repository/subscription.repository.interface';
import { HelperModule } from 'src/helpers/helper.module';
import { SubscriptionsModule } from '../subscriptions.module';
import { ScheduledUpgradeChargebeeHandler } from './handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from './handler/scheduled-upgrade-database.handler';
import { InstantUpgradeChargebeeHandler } from './handler/instant-upgrade-chargebee.handler';
import { InstantUpgradeRenewalDateHandler } from './handler/instant-upgrade-renewal-date.handler';
import { UpdateDatabaseHandler } from './handler/update-database.handler';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { CreditUpgradeHandler } from './handler/credit-upgrade.handler';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { InstantAnnualUpgradeChargebeeHandler } from './handler/instant-annual-upgrade-chargebee.handler';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { AnnualSubscriptionCreditRenewHandler } from './handler/annual-subscription-credit-renew.handler';
import { ScheduledAnnualUpgradeChargebeeHandler } from './handler/scheduled-annual-upgrade-chargebee.handler';
import { EmailHandler } from './handler/email.handler';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { AnalyticsHandler } from './handler/analytics.handler';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { AllAccessHandler } from './handler/all-access.handler';
import { KisiModule } from 'src/kisi/kisi.module';
import { FutureSubscriptionDatabaseUpdateHandler } from './handler/future-subscription-database-update.handler';
import { FutureSubscriptionCreditUpgradeHandler } from './handler/future-subscription-credit-upgrade.handler';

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
    FutureSubscriptionCreditUpgradeHandler,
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
