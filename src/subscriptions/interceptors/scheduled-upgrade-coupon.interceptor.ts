import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor, UnauthorizedException } from '@nestjs/common';
import { Observable } from 'rxjs';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SUBSCRIPTION_REPOSITORY_INTERFACE, SubscriptionRepositoryInterface } from '../repository/subscription.repository.interface';
import { PlanUpdateType } from '../types/subscription';

@Injectable()
export class ScheduledUpgradeCouponInterceptor implements NestInterceptor {
    constructor(
        @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
        private readonly subscriptionRepository: SubscriptionRepositoryInterface,
        private readonly chargebeeService: ChargebeeService,
    ){}

    async intercept(
        context: ExecutionContext,
        next: CallHandler<any>,
    ): Promise<Observable<any>> {
        const req = context.switchToHttp().getRequest();
        const userId = req.user?.sub;
        const coupon: string | undefined = req.body?.coupon; 
        const upgradeType: PlanUpdateType | undefined = req.body?.upgrade_type;

        //Only for SCHEDULED upgrades + coupon present 
        if(!coupon || upgradeType !== PlanUpdateType.SCHEDULED){
            return next.handle();
        }

        if (!userId) {
            throw new UnauthorizedException('User not found');
        }

        const subscription = await this.subscriptionRepository.getSubscriptionByUserId(userId);

        await this.chargebeeService.updateSubscriptionCoupons(
            subscription.chargebee_id,
            [coupon],
        );

        //As coupon will only be used on next billing date
        const couponAppliedAt = subscription?.next_billing_date ?? new Date(); 

        const couponEndDate: Date | null =
            await this.subscriptionRepository.calculateCouponEndDate(
                coupon,
                couponAppliedAt,
            );

        await this.saveCouponToDB(userId, coupon, couponAppliedAt, couponEndDate);

        return next.handle();
    }

    @CatchWithSentry('ScheduledUpgradeCouponInterceptor: DB update failed', { rethrowError: true })
    private async saveCouponToDB(userId: string, coupon: string, couponAppliedAt: Date, couponEndDate: Date | null): Promise<void> {
        await this.subscriptionRepository.updateByUserId(userId, {
            coupon,
            coupon_applied_at: couponAppliedAt,
            coupon_expire_at: couponEndDate,
        });
    }
}