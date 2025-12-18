import { Injectable } from "@nestjs/common";
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class EstimateChargeHandler extends BaseChainHandler<UpgradeContext> {
    constructor(readonly subscriptionService: SubscriptionsService){
        super();
    }
    async execute(context: UpgradeContext): Promise<UpgradeContext> {
        const { userSubscription } = context;

        const subscriptionChargebeeId = userSubscription.chargebee_id;
        const isBillingAddressRequired = 
            userSubscription.user.country.require_billing_address;
        
        await this.subscriptionService.createNextBillingEstimate(
            subscriptionChargebeeId,
            isBillingAddressRequired,
            { subscription: userSubscription }
        );
        
        return context;
    }
}