import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { SUBSCRIPTION_REPOSITORY_INTERFACE, SubscriptionRepositoryInterface } from '../repository/subscription.repository.interface';
import { PlanUpdateType } from '../types/subscription';

@Injectable()
export class ScheduledUpgradeCouponInterceptor implements NestInterceptor {
    constructor(
        @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
        private readonly subscriptionRepository: SubscriptionRepositoryInterface,
        private readonly chargebeeService: ChargebeeService,
    ){}

    intercept(context: ExecutionContext, next: CallHandler<any>): Observable<any> | Promise<Observable<any>> {
        const req = context.switchToHttp().getRequest();
        const userId = req.user?.sub;
        const coupon: string | undefined = req.body?.coupon; 
        const upgradeType: PlanUpdateType | undefined = req.body?.upgrade_type;

        //Only for SCHEDULED upgrades + coupon present 
        if(!coupon || upgradeType !== PlanUpdateType.SCHEDULED){
            return next.handle();
        }

        return from(this.subscriptionRepository.getSubscriptionByUserId(userId)).pipe(
            switchMap((sub) => from(
                this.chargebeeService.updateSubscriptionCoupons(sub.chargebee_id, [coupon]),
            )),
            switchMap(() => from(
                    (async () => {
                    const couponAppliedAt = new Date();

                    const couponEndDate: Date | null =
                        await this.subscriptionRepository.calculateCouponEndDate(
                        coupon,
                        couponAppliedAt,
                        );

                    return this.subscriptionRepository.updateByUserId(userId, {
                        coupon,
                        coupon_applied_at: couponAppliedAt,
                        coupon_expire_at: couponEndDate,
                    });
                    })(),
            )),
            switchMap(() => next.handle()),
        );
    }
}