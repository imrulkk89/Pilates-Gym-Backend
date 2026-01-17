import { Inject, Injectable } from '@nestjs/common';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SUBSCRIPTION_REPOSITORY_INTERFACE, SubscriptionRepositoryInterface } from 'src/subscriptions/repository/subscription.repository.interface';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class CouponDatabaseHandler extends BaseChainHandler<UpgradeContext> {
    constructor(
        @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
        private readonly subscriptionRepository: SubscriptionRepositoryInterface,){
        super();
    };

    protected async execute(context: UpgradeContext): Promise<UpgradeContext> {
        const { subscriptionUpgradeInfo, userSubscription,  } = context;

        const existingCoupon = userSubscription?.coupon || null;
        const incomingCoupon = subscriptionUpgradeInfo?.coupon || null;
        const coupon = incomingCoupon ?? existingCoupon;

        //Early return if coupon is not available
        if (!coupon) {
            return context;
        }

        const isNewCoupon = !!incomingCoupon && incomingCoupon !== existingCoupon;

        const now = new Date();
        const isScheduledUpgrade = subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED;
        const existingCouponAppliedAt =
            userSubscription?.coupon_applied_at ??
            userSubscription?.start_date ??
            userSubscription?.next_billing_date ??
            userSubscription?.created_at ??
            now;

        let couponAppliedAt: Date;
        
        if (isNewCoupon) {
            couponAppliedAt = isScheduledUpgrade 
                ? (userSubscription?.next_billing_date ?? now) 
                : now;
        } else {
            couponAppliedAt = existingCouponAppliedAt;
        }

        const couponEndDate: Date | null = 
            await this.subscriptionRepository.calculateCouponEndDate(
                coupon, 
                couponAppliedAt
            );
        
        await this.saveCouponToDB(
            userSubscription.user_id, 
            coupon, 
            couponAppliedAt, 
            couponEndDate
        );
        

        return context;
    }

    @CatchWithSentry('CouponDatabaseHandler.saveCouponToDB: DB update failed!')
    private async saveCouponToDB(
        userId: string, 
        coupon: string, 
        couponAppliedAt: Date, 
        couponEndDate: Date | null
    ): Promise<void> {
        await this.subscriptionRepository.updateByUserId(userId, {
            coupon,
            coupon_applied_at: couponAppliedAt,
            coupon_expire_at: couponEndDate,
        });
    }
}