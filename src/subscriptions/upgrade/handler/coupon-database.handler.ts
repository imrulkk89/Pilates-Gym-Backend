import { Inject, Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from './context/upgrade-context';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CouponDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    private readonly prismaService: PrismaService,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {
    super();
  }

  protected async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;

    const existingCoupon = userSubscription?.coupon || null;
    const incomingCoupon = subscriptionUpgradeInfo?.coupon || null;
    const coupon = incomingCoupon ?? existingCoupon;

    //Early return if coupon is not available
    if (!coupon) {
      return context;
    }

    let couponInfo = null;

    try {
      couponInfo = await this.prismaService.coupon.findUnique({
        where: { chargebee_id: coupon },
      });
    } catch (error) {
      // Log. Do not throw - allow upgrade to continue
      Sentry.withScope((scope) => {
        scope.setTransactionName(
          'CouponDatabaseHandler.execute: Coupon not found!',
        );
        scope.setExtras({
          coupon,
          upgradeType: subscriptionUpgradeInfo.upgrade_type,
        });
        Sentry.captureException(error);
      });
    }

    const isNewCoupon = !!incomingCoupon && incomingCoupon !== existingCoupon;

    // Do not save one time coupon if the upgrade is instant
    if (
      isNewCoupon &&
      couponInfo?.duration_type === 'one_time' &&
      subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.INSTANT
    ) {
      // If user has an existing coupon, remove it from the database
      if (existingCoupon) {
        await this.saveCouponToDB(userSubscription.user_id, null, null, null);
      }
      return context;
    }

    const now = new Date();
    const isScheduledUpgrade =
      subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED;
    const existingCouponAppliedAt =
      userSubscription?.coupon_applied_at ??
      userSubscription?.start_date ??
      userSubscription?.activated_date;

    let couponAppliedAt: Date;

    if (isNewCoupon) {
      couponAppliedAt = isScheduledUpgrade
        ? userSubscription?.next_billing_date ?? now
        : now;
    } else {
      couponAppliedAt = existingCouponAppliedAt;
    }

    const couponEndDate: Date | null =
      await this.subscriptionRepository.calculateCouponEndDate(
        coupon,
        couponAppliedAt,
      );

    await this.saveCouponToDB(
      userSubscription.user_id,
      coupon,
      couponAppliedAt,
      couponEndDate,
    );

    return context;
  }

  @CatchWithSentry('CouponDatabaseHandler.saveCouponToDB: DB update failed!')
  private async saveCouponToDB(
    userId: string,
    coupon: string | null,
    couponAppliedAt: Date | null,
    couponEndDate: Date | null,
  ): Promise<void> {
    await this.subscriptionRepository.updateByUserId(userId, {
      coupon,
      coupon_applied_at: couponAppliedAt,
      coupon_expire_at: couponEndDate,
      next_billing_details: null, // Reset next billing details to trigger recalculation
    });
  }
}
