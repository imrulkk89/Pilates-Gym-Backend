import { Inject, Injectable } from '@nestjs/common';
import { PriceType, ScheduledSubscriptionChange } from '@prisma/client';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SegmentEventNames } from 'src/segment/common/events';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { UserWithCountry } from 'src/users/types';
import { CancelScheduledChangeDto } from '../dto/cancel-scheduled-change.dto';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { UpgradeSubscriptionDto } from '../dto/upgrade-subscription.dto';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from '../repository/subscription.repository.interface';
import { SubscriptionsService } from '../subscriptions.service';
import {
  PlanCadenceType,
  PlanUpdateType,
  UpgradeActionStrategy,
} from '../types/subscription';
import { AllAccessHandler } from './handler/all-access.handler';
import { AnalyticsHandler } from './handler/analytics.handler';
import { AnnualSubscriptionCreditRenewHandler } from './handler/annual-subscription-credit-renew.handler';
import { UpgradeContext } from './handler/context/upgrade-context';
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
import { FutureAnnualUpgradeStrategy } from './strategy/annual/future-annual-upgrade.strategy';
import { InstantAnnualSubscriptionUpgradeStrategy } from './strategy/annual/instant-annual-upgrade.strategy';
import { ScheduledAnnualSubscriptionUpgradeStrategy } from './strategy/annual/scheduled-annual-upgrade.strategy';
import { FutureMonthlyUpgradeStrategy } from './strategy/monthly/future-monthly-upgrade.strategy';
import { InstantMonthlySubscriptionUpgradeStrategy } from './strategy/monthly/instant-monthly-upgrade.strategy';
import { ScheduledMonthlySubscriptionUpgradeStrategy } from './strategy/monthly/scheduled-monthly-upgrade.strategy';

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
    private readonly allAccessHandler: AllAccessHandler,
    private readonly analyticsService: AnalyticsService,
    private readonly subscriptionHelpers: SubscriptionHelper,
    private readonly futureSubscriptionDatabaseUpdateHandler: FutureSubscriptionDatabaseUpdateHandler,
    private readonly socketlabsService: SocketlabsService,
    private readonly estimateChargeHandler: EstimateChargeHandler,
    private readonly couponDatabaseHandler: CouponDatabaseHandler,
  ) {
    this.monthlyStrategies = {
      [PlanUpdateType.INSTANT]: new InstantMonthlySubscriptionUpgradeStrategy(
        instantUpgradeChargebeeHandler,
        instantUpgradeRenewalDateHandler,
        creditUpgradeHandler,
        updateDatabaseHandler,
        analyticsHandler,
        allAccessHandler,
        emailHandler,
        estimateChargeHandler,
        couponDatabaseHandler,
      ),
      [PlanUpdateType.SCHEDULED]:
        new ScheduledMonthlySubscriptionUpgradeStrategy(
          scheduleUpgradeChargebeeHandler,
          scheduledUpgradeDatabaseHandler,
          emailHandler,
          analyticsHandler,
          estimateChargeHandler,
          couponDatabaseHandler,
        ),
      [PlanUpdateType.FUTURE]: new FutureMonthlyUpgradeStrategy(
        instantUpgradeChargebeeHandler,
        futureSubscriptionDatabaseUpdateHandler,
        analyticsHandler,
        emailHandler,
        estimateChargeHandler,
        couponDatabaseHandler,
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
        allAccessHandler,
        estimateChargeHandler,
        couponDatabaseHandler,
      ),
      [PlanUpdateType.SCHEDULED]:
        new ScheduledAnnualSubscriptionUpgradeStrategy(
          scheduledAnnualUpgradeChargebeeHandler,
          scheduledUpgradeDatabaseHandler,
          emailHandler,
          analyticsHandler,
          estimateChargeHandler,
          couponDatabaseHandler,
        ),
      [PlanUpdateType.FUTURE]: new FutureAnnualUpgradeStrategy(
        instantUpgradeChargebeeHandler,
        futureSubscriptionDatabaseUpdateHandler,
        annualSubscriptionCreditRenewHandler,
        analyticsHandler,
        emailHandler,
        estimateChargeHandler,
        couponDatabaseHandler,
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

  @CatchWithSentry('Plan Upgrade Error: Upgrade Monthly Plan', {
    rethrowError: true,
  })
  async upgradeMonthlySubscription(
    userId: string,
    subscriptionData: UpgradeSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    const context = await this.getUpgradeContext(userId, subscriptionData);

    const strategy = this.monthlyStrategies[subscriptionData.upgrade_type];
    return strategy.upgrade(context);
  }

  @CatchWithSentry('Plan Upgrade Error: Upgrade Annual Plan', {
    rethrowError: true,
  })
  async upgradeAnnualSubscription(
    userId: string,
    subscriptionData: UpgradeSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    const context = await this.getUpgradeContext(userId, subscriptionData);

    const strategy = this.annualStrategies[subscriptionData.upgrade_type];
    return strategy.upgrade(context);
  }

  async cancelScheduledChanges(
    userId: string,
    subscriptionData: CancelScheduledChangeDto,
  ): Promise<SubscriptionResponseDto> {
    const removeScheduledChanges =
      await this.chargebeeService.cancelSubscriptionScheduledChanges(
        subscriptionData.chargebee_id,
      );

    const subscriptionWithChanges: SubscriptionResponseDto =
      await this.subscriptionsService.findByUserId(userId);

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

    const isBillingAddressRequired =
      subscriptionWithChanges?.user?.country?.require_billing_address ?? false;

    await this.subscriptionsService.createNextBillingEstimate(
      subscriptionData.chargebee_id,
      isBillingAddressRequired,
    );

    await this.scheduledCancelEmail(subscriptionWithChanges);
    await this.scheduledCancelAnalyticsTracker(subscriptionWithChanges);

    const updatedSubscriptionInfo =
      await this.subscriptionsService.findByUserId(userId);

    return updatedSubscriptionInfo;
  }

  async upgradeWebhookResolver(
    userId: string,
    newPriceIds: string[],
    { isAnnual }: { isAnnual?: boolean } = {},
  ): Promise<void> {
    const [userSubscription, chargebeeSubscription] =
      await this.getSubscriptionInfoByUserId(userId);

    const subscriptionData: UpgradeSubscriptionDto = {
      price_ids: newPriceIds,
      cadence_type:
        userSubscription.billing_period === 'month'
          ? PlanCadenceType.MONTHLY
          : PlanCadenceType.ANNUAL,
      upgrade_type: PlanUpdateType.INSTANT, // Scheduled upgrade will turn into an instant upgrade type when the subscription_renewed webhook hits
    };

    const context = new UpgradeContext(
      subscriptionData,
      userSubscription,
      chargebeeSubscription,
    );

    if (isAnnual) {
      this.annualSubscriptionCreditRenewHandler
        .setNext(this.allAccessHandler)
        .setNext(this.analyticsHandler)
        .setNext(this.emailHandler);

      await this.annualSubscriptionCreditRenewHandler.handle(context);
    } else {
      this.allAccessHandler
        .setNext(this.analyticsHandler)
        .setNext(this.emailHandler);
      await this.allAccessHandler.handle(context);
    }
  }

  @CatchWithSentry('Plan Upgrade Error: Cancel Scheduled Changes')
  private async scheduledCancelAnalyticsTracker(
    userSubscription: SubscriptionResponseDto,
  ): Promise<void> {
    const userId: string = userSubscription.user.id;

    const scheduledPlan = userSubscription.scheduled_changes.find(
      (change) => change.old_item !== 'Roaming',
    );

    if (!scheduledPlan) return;

    const allAccess = !!userSubscription.all_access;
    this.subscriptionHelpers.planId = scheduledPlan.new_item;

    const oldPlanPeriod = userSubscription.billing_period;
    const newPlanPeriod = scheduledPlan.chargebee_price.period_unit;

    const eventName = SegmentEventNames.SCHEDULED_CHANGE_CANCELLED;

    const scheduledPlanPriceDetail = scheduledPlan?.chargebee_price;

    const oldPlanPriceDetail = userSubscription.subscription_items.find(
      (item: any) => item.type === PriceType.PLAN,
    );

    const isUpgrade =
      oldPlanPriceDetail.price.price < scheduledPlanPriceDetail?.price;

    const properties: any = {
      all_access: allAccess,
      country: userSubscription.user.country.name,
      membership_start_date: userSubscription.start_date,
      new_plan: scheduledPlan?.new_price_id,
      old_plan: scheduledPlan?.old_price_id,
      plan: this.subscriptionHelpers.planLabel,
      new_plan_price: scheduledPlanPriceDetail?.price
        ? scheduledPlanPriceDetail.price
        : 0,
      currency: scheduledPlanPriceDetail?.currency ?? '',
      plan_cadence: scheduledPlanPriceDetail?.period_unit ?? '',
      renewal_date: userSubscription.next_billing_date,
      studio: userSubscription.studio.name,
      studio_id: userSubscription.studio_id,
      type: isUpgrade ? 'Upgrade' : 'Downgrade',
      changed_cadence: oldPlanPeriod !== newPlanPeriod,
      region_code: userSubscription.user.country.country_code,
      region: userSubscription.user.country.name,
    };

    await this.analyticsService.track(eventName, { userId }, properties);
  }

  private async scheduledCancelEmail(
    userSubscription: SubscriptionResponseDto,
  ): Promise<void> {
    // Get string with list of scheduled changes
    const cancelledChangesList =
      userSubscription.scheduled_changes.reduce(
        (acc, change: ScheduledSubscriptionChange) => {
          return (
            acc +
            `<li>${this.getChangeDescription(change, userSubscription.studio.timezone)}</li>`
          );
        },
        '<ul>',
      ) + '</ul>';

    await this.socketlabsService.sendCancelScheduledChangeEmail(
      userSubscription.user as unknown as UserWithCountry,
      {
        scheduled_changes: cancelledChangesList,
      },
    );
  }

  private getChangeDescription(change: any, timezone: string): string {
    const { old_item, new_item, chargebee_price, effective_date } = change;
    const formattedDate = format(
      toZonedTime(effective_date, timezone),
      'do MMM yyyy',
    );

    if (old_item === 'Roaming' && !new_item) {
      return `Removing All-Access Add-on on ${formattedDate}`;
    }

    if (!old_item && new_item === 'Roaming') {
      return `Adding All-Access Add-on on ${formattedDate}`;
    }

    this.subscriptionHelpers.planId = new_item;

    const planDetails = `${this.subscriptionHelpers.planLabel} ${this.subscriptionHelpers.getPlanCadence(chargebee_price.price_id)} (${chargebee_price.currency} ${(chargebee_price.price / 100).toFixed(2)})`;

    return `Changing Plan to ${planDetails} on ${formattedDate}`;
  }
}
