import { Inject, Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from '../repository/subscription.repository.interface';
import { UpgradeActionStrategy, PlanUpdateType } from '../types/subscription';
import { UpgradeContext } from './handler/context/upgrade-context';
import { InstantMonthlySubscriptionUpgradeStrategy } from './strategy/monthly/instant-monthly-upgrade.strategy';
import { ScheduledMonthlySubscriptionUpgradeStrategy } from './strategy/monthly/scheduled-monthly-upgrade.strategy';
import { UpgradeSubscriptionDto } from '../dto/upgrade-subscription.dto';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { SubscriptionsService } from '../subscriptions.service';
import { ScheduledUpgradeChargebeeHandler } from './handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from './handler/scheduled-upgrade-database.handler';
import { InstantUpgradeChargebeeHandler } from './handler/instant-upgrade-chargebee.handler';
import { UpdateDatabaseHandler } from './handler/update-database.handler';
import { CreditUpgradeHandler } from './handler/credit-upgrade.handler';
import { InstantUpgradeRenewalDateHandler } from './handler/instant-upgrade-renewal-date.handler';
import { InstantAnnualSubscriptionUpgradeStrategy } from './strategy/annual/instant-annual-upgrade.strategy';
import { ScheduledAnnualSubscriptionUpgradeStrategy } from './strategy/annual/scheduled-annual-upgrade.strategy';
import { InstantAnnualUpgradeChargebeeHandler } from './handler/instant-annual-upgrade-chargebee.handler';
import { AnnualSubscriptionCreditRenewHandler } from './handler/annual-subscription-credit-renew.handler';
import { CancelScheduledChangeDto } from '../dto/cancel-scheduled-change.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { ScheduledAnnualUpgradeChargebeeHandler } from './handler/scheduled-annual-upgrade-chargebee.handler';
import { EmailHandler } from './handler/email.handler';
import { AnalyticsHandler } from './handler/analytics.handler';
import { AllowDoorAccessHandler } from './handler/allow-door-access.handler';
import { ScheduledCancelAnalyticsHandler } from './handler/scheduled-cancel-analytics.handler';

@Injectable()
export class UpgradeService {
  private readonly monthlyStrategies: {
    [key in PlanUpdateType]: UpgradeActionStrategy;
  };

  private readonly annualStrategies: {
    [key in PlanUpdateType]: UpgradeActionStrategy;
  };

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly chargebeeService: ChargebeeService,
    private readonly scheduleUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
    private readonly scheduledUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly instantUpgradeRenewalDateHandler: InstantUpgradeRenewalDateHandler,
    private readonly creditUpgradeHandler: CreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
    private readonly instantAnnualUpgradeChargebeeHandler: InstantAnnualUpgradeChargebeeHandler,
    private readonly annualSubscriptionCreditRenewHandler: AnnualSubscriptionCreditRenewHandler,
    private readonly scheduledAnnualUpgradeChargebeeHandler: ScheduledAnnualUpgradeChargebeeHandler,
    private readonly prismaService: PrismaService,
    private readonly emailHandler: EmailHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly allowDoorAccessHandler: AllowDoorAccessHandler,
    private readonly scheduledCancelAnalyticsHandler: ScheduledCancelAnalyticsHandler,
  ) {
    this.monthlyStrategies = {
      [PlanUpdateType.INSTANT]: new InstantMonthlySubscriptionUpgradeStrategy(
        instantUpgradeChargebeeHandler,
        instantUpgradeRenewalDateHandler,
        creditUpgradeHandler,
        updateDatabaseHandler,
        analyticsHandler,
        allowDoorAccessHandler,
        emailHandler,
      ),
      [PlanUpdateType.SCHEDULED]:
        new ScheduledMonthlySubscriptionUpgradeStrategy(
          scheduleUpgradeChargebeeHandler,
          scheduledUpgradeDatabaseHandler,
          emailHandler,
          analyticsHandler,
          allowDoorAccessHandler,
        ),
    };

    this.annualStrategies = {
      [PlanUpdateType.INSTANT]: new InstantAnnualSubscriptionUpgradeStrategy(
        instantAnnualUpgradeChargebeeHandler,
        instantUpgradeRenewalDateHandler,
        creditUpgradeHandler,
        updateDatabaseHandler,
        annualSubscriptionCreditRenewHandler,
        analyticsHandler,
        emailHandler,
      ),
      [PlanUpdateType.SCHEDULED]:
        new ScheduledAnnualSubscriptionUpgradeStrategy(
          scheduledAnnualUpgradeChargebeeHandler,
          scheduledUpgradeDatabaseHandler,
          emailHandler,
          analyticsHandler,
        ),
    };
  }

  protected async getSubscriptionInfoByUserId(
    userId: string,
  ): Promise<[SubscriptionResponseDto, ChargebeeSubscription]> {
    const userSubscription: SubscriptionResponseDto =
      await this.subscriptionsService.findByUserId(userId);

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        userSubscription.user.chargebee_id,
      );

    return [userSubscription, chargebeeSubscription];
  }

  protected async getUpgradeContext(
    userId: string,
    subscriptionData: UpgradeSubscriptionDto,
  ): Promise<UpgradeContext> {
    const [userSubscription, chargebeeDetails] =
      await this.getSubscriptionInfoByUserId(userId);

    const context = new UpgradeContext(
      subscriptionData,
      userSubscription,
      chargebeeDetails,
    );
    return context;
  }

  @CatchWithSentry('Plan Upgrade Error: Upgrade Monthly Plan')
  async upgradeMonthlySubscription(
    userId: string,
    subscriptionData: UpgradeSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    const context = await this.getUpgradeContext(userId, subscriptionData);

    const strategy = this.monthlyStrategies[subscriptionData.upgrade_type];
    return strategy.upgrade(context);
  }

  @CatchWithSentry('Plan Upgrade Error: Upgrade Annual Plan')
  async upgradeAnnualSubscription(
    userId: string,
    subscriptionData: UpgradeSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    const context = await this.getUpgradeContext(userId, subscriptionData);

    const strategy = this.annualStrategies[subscriptionData.upgrade_type];
    return strategy.upgrade(context);
  }

  @CatchWithSentry('Plan Upgrade Error: Cancel Scheduled Changes')
  async cancelScheduledChanges(
    userId: string,
    subscriptionData: CancelScheduledChangeDto,
  ): Promise<SubscriptionResponseDto> {
    const removeScheduledChanges =
      await this.chargebeeService.cancelSubscriptionScheduledChanges(
        subscriptionData.chargebee_id,
      );

    await this.scheduledCancelAnalyticsHandler.execute(userId);

    if (removeScheduledChanges) {
      const scheduledChanges =
        await this.prismaService.scheduledSubscriptionChange.findMany({
          where: { subscription_id: subscriptionData.subscription_id },
        });

      for (const change of scheduledChanges) {
        await this.prismaService.scheduledSubscriptionChange.delete({
          where: { id: change.id },
        });
      }
    }

    const updatedSubscriptionInfo =
      await this.subscriptionsService.findByUserId(userId);

    return updatedSubscriptionInfo;
  }
}
