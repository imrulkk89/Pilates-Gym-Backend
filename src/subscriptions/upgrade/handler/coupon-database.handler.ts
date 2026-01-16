import { Inject, Injectable } from '@nestjs/common';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SUBSCRIPTION_REPOSITORY_INTERFACE, SubscriptionRepositoryInterface } from 'src/subscriptions/repository/subscription.repository.interface';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class CouponDatabaseHandler extends BaseChainHandler<UpgradeContext> {
    constructor(
        @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
        private readonly subscriptionRepository: SubscriptionRepositoryInterface,){
        super();
    };

    protected async execute(context: UpgradeContext): Promise<UpgradeContext> {
        const { subscriptionUpgradeInfo, userSubscription } = context;

        //Early return if coupon is not available
        if(!subscriptionUpgradeInfo?.coupon) {
            return context;
        }
        
        const couponAppliedAt = userSubscription?.coupon_applied_at ?? new Date();

        const couponEndDate: Date | null = 
            await this.subscriptionRepository.calculateCouponEndDate(
                subscriptionUpgradeInfo.coupon, 
                couponAppliedAt
            );
        
        await this.saveCouponToDB(
            userSubscription.user_id, 
            subscriptionUpgradeInfo.coupon, 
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