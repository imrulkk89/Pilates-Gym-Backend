import { Injectable } from "@nestjs/common";
import { ChargebeePlanPrice, OrphanUser, SubscriptionList, SubscriptionListItem, UserWithoutSubs } from "../types";
import { PrismaService } from "src/prisma/prisma.service";
import { HomeStudio, Survey, Subscription } from "@prisma/client";
import { ChargebeeService } from "../../chargebee/chargebee.service";
import { Subscription as ChargebeeSubscripiton, Item } from 'chargebee-typescript/lib/resources';
import delay from "src/helpers/delay";
import { elementAt } from "rxjs";

@Injectable()
export class SubscriptionSyncService {

    private chargebeeSubs: ChargebeeSubscripiton[] = [];
    private orphanUserSubs: ChargebeeSubscripiton[] = [];
    private chargebeePlanPrices: ChargebeePlanPrice[] = [];
    private survey: Survey;
    private studio: HomeStudio;

    constructor(
        private readonly prismaService: PrismaService,
        private readonly chargebeeService: ChargebeeService
    ){
        this.init();
    }

    private async init(): Promise<void> {
        this.chargebeePlanPrices = await this.getChargebeePlanPrices();
        this.survey = await this.getSurvey();
        this.studio = await this.getStudio();
    }

    public async syncSubscriptions(): Promise<any> {
        await this.getChargebeeSubscriptionList();
    }

    protected async getUsersWithoutSubscription(): Promise<UserWithoutSubs[]> {
        return await this.prismaService.$queryRaw` 
        SELECT 
            U.id as user_id,
            U.email,
            U.chargebee_id
        FROM 
            public."User" AS U
        LEFT JOIN
            public."Subscription" AS SUB ON U.id = SUB.user_id
        WHERE
            SUB.user_id IS NULL;
        `;
    }

    protected async getSurvey(): Promise<Survey> {
        return await this.prismaService.survey.findFirst({
            where: { option: 'other'},
        });
    }

    protected async getStudio(): Promise<HomeStudio> {
        return await this.prismaService.homeStudio.findFirst();
    }

    protected async getChargebeePlanPrices(): Promise<ChargebeePlanPrice[]> {
        return await this.chargebeeService.findAll();
    }

    private async getChargebeeSubscriptionList(nextOffset: any = null, recordsUpdated: number = 0): Promise<void> {
        const options: any = {
            limit: 100, // max
        };

        if(nextOffset) 
            options.offset = nextOffset;

        const subscriptionList: SubscriptionList = await this.chargebeeService.getChargebeeSubscripitons(options);

        subscriptionList.list.forEach((item: SubscriptionListItem ) => {
            this.chargebeeSubs.push(item.subscription);
        });

        //update subscription
        await this.updateSubscriptions();

        const recordsFetched = recordsUpdated + subscriptionList.list.length;
        console.log(`Updated ${recordsFetched} records`);

        if(subscriptionList.next_offset){
            console.log('Waiting 1 second...');
            await delay(1000);

            // Get next page and sync data
            await this.getChargebeeSubscriptionList(subscriptionList.next_offset, recordsFetched);
        }
    }

    private async updateSubscriptions(): Promise<void> {        
        while(this.chargebeeSubs.length){
            const item: ChargebeeSubscripiton = this.chargebeeSubs.pop();
            const subExists: Subscription = await this.prismaService.subscription.findUnique({
                where: { chargebee_id: item.id }
            });

            if (subExists) {
                await this.updateSingleSubscription(item, subExists);
            } else {
                this.orphanUserSubs.push(item);    
            }
        }
    }

    private async updateSingleSubscription(chargebeeData: ChargebeeSubscripiton, data: Subscription): Promise<void> {

        if(chargebeeData.current_term_start){
            data.start_date = new Date(chargebeeData.current_term_start * 1000);
        }

        if(chargebeeData.next_billing_at){
            data.next_billing_date = new Date(chargebeeData.next_billing_at * 1000);
        }

        if(chargebeeData.current_term_end) {
            data.end_date = new Date(chargebeeData.current_term_end * 1000);
        }

        // Update the existing subscription
        await this.prismaService.subscription.update({
            where: { chargebee_id: chargebeeData.id },
            data
        });
    }


    private async attachOrphanUserWithSub(): Promise<void> {
        const usersWithoutSubs: UserWithoutSubs[] = await this.getUsersWithoutSubscription();

        while(this.orphanUserSubs.length){
            const item: ChargebeeSubscripiton = this.orphanUserSubs.pop();
            usersWithoutSubs.forEach((element: UserWithoutSubs) => {
                if(element.chargebee_id === item.customer_id){

                }
            });
        }
    }

    private validateOrphanUserSubData(chargebeeSub: ChargebeeSubscripiton, userData: UserWithoutSubs): boolean {

        if(!userData.email){
            console.log(`User email not found! user chargebee_id: ${userData.chargebee_id}`);
            return false;
        }

        if(!chargebeeSub || !Array.isArray(chargebeeSub?.subscription_items) || chargebeeSub?.subscription_items.length === 0){
            console.log( `Invalid chargebee subscription data: Missing or empty subscription_items. user chargebee_id: ${chargebeeSub?.customer_id || userData.chargebee_id}`);
            return false;
        }

        if(!chargebeeSub.billing_period_unit){
            console.log(`Invalid chargebee subscription data: Missing billing_period_unit. user chargebee_id: ${chargebeeSub?.customer_id || userData.chargebee_id}`);
            return false;
        }

        const hasInvalidItem = chargebeeSub?.subscription_items.some((item: any) => {
            if (!item?.item_price_id) {
              console.log(
                `Invalid chargebee subscription data: Missing item_price_id. user chargebee_id: ${chargebeeSub?.customer_id || userData.chargebee_id}`,
              );
              return true;
            }
            return false;
        });

        if(hasInvalidItem)
            return false;

        if(!chargebeeSub?.current_term_start){
            console.log(`Invalid chargebee subscription data: Missing current_term_start. user chargebee_id: ${chargebeeSub?.customer_id || userData.chargebee_id}`);    
            return false;
        }

        if(!chargebeeSub?.current_term_end){
           console.log(`Invalid chargebee subscription data: Missing current_term_end. user chargebee_id: ${chargebeeSub?.customer_id || userData.chargebee_id}`);
           return false; 
        }

        if(!chargebeeSub?.next_billing_at){
           console.log(`Invalid chargebee subscription data: Missing next_billing_at. user chargebee_id: ${chargebeeSub?.customer_id || userData.chargebee_id}`);
           return false;                 
        }

        return true;
    }

    private getTypeOfAllAccess(
        chargebeeInfo: ChargebeePlanPrice[],
        priceIds: string[],
      ): string | null {
        const selectedPlan = chargebeeInfo.find(
          (item) =>
            item.price_id === priceIds.find((price) => !price.includes('Roaming')),
        );
    
        const isRoaming =
          selectedPlan.entitlements.includes('roaming') ||
          priceIds.find((price) => price.includes('Roaming'));
    
        if (isRoaming) {
          if (selectedPlan.entitlements.includes('roaming')) {
            return 'included';
          }
          return 'purchased';
        }
        return null;
    }

    
    private async updateAnOrphanUser(chargebeeSub: ChargebeeSubscripiton, orphanUser: UserWithoutSubs): Promise<void> {
        const subscriptionItems = chargebeeSub.subscription_items;
        
        const priceIds: string[] = subscriptionItems.map(
            (item:any) => item.item_price_id
        );
        
        const startDate: Date = new Date(
            chargebeeSub.current_term_start * 1000
        );

        const endDate: Date = new Date(
            chargebeeSub.current_term_end * 1000
        );

        const nextBillingDate: Date = new Date(
            chargebeeSub.next_billing_at * 1000
        );

        const itemPriceId: string = priceIds.find(
            (item: any) => !item.include('Roaming')
        );

        const { item_id }: ChargebeePlanPrice = this.chargebeePlanPrices.find(
            (element: ChargebeePlanPrice) => 
                element.price_id === itemPriceId
        );   
    }
}