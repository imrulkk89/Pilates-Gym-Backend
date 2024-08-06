import { Injectable } from "@nestjs/common";
import { HomeStudio, Survey } from "@prisma/client";
import { Subscription as ChargebeeSubscripiton, Item } from 'chargebee-typescript/lib/resources';
import { PrismaService } from "src/prisma/prisma.service";
import { AnalyticsService } from "src/segment/analytics.service";
import { ChargebeeService } from "../../chargebee/chargebee.service";
import { ChargebeePlanPrice, SubscriptionList, SubscriptionListItem, UserWithoutSubs, SubscriptionWithUserInfo } from "../types";
import delay from "src/helpers/delay";
import { createObjectCsvWriter } from 'csv-writer'; 
import { CsvWriter } from 'csv-writer/src/lib/csv-writer';


@Injectable()
export class SubscriptionSyncService {

    private static chargebeeSubs: ChargebeeSubscripiton[] = [];
    private static orphanUserSubs: ChargebeeSubscripiton[] = [];
    private static chargebeePlanPrices: ChargebeePlanPrice[] = [];
    private static survey: Survey;
    private static studio: HomeStudio;
    private csvWriter: CsvWriter<typeof createObjectCsvWriter>;
    private records: any[] = [];

    constructor(
        private readonly prismaService: PrismaService,
        private readonly chargebeeService: ChargebeeService,
        private readonly analyticsService: AnalyticsService, 
    ){
        this.init();
    }

    private async init(): Promise<void> {
        try {
            const chargebee_plan_price = await this.getChargebeePlanPrices();
            chargebee_plan_price.forEach(item => {
                SubscriptionSyncService.chargebeePlanPrices.push(item);
            });
            SubscriptionSyncService.survey = await this.getSurvey();
            SubscriptionSyncService.studio = await this.getStudio();

            this.csvWriter = createObjectCsvWriter({
                path: 'output.csv',
                header: [
                    { id: 'name',    title: 'Name' },
                    { id: 'email',   title: 'Email'},
                    { id: 'plan',    title: 'Plan'},
                    { id: 'roaming', title: 'Roaming'},
                    { id: 'coupon',  title: 'Coupon'},
                    { id: 'next_billing_date', title: 'Next Billing Date'}
                ]
            });

        } catch (error) {
            console.error('Error during SubscriptionSyncService::init', error);
        }
    }

    public async syncSubscriptions(): Promise<void> {

        await this.getChargebeeSubscriptionList();

        //updating orphan users
        // creating invoice for orphan users in progress, that's why it's blocked for now and request to review rest of the code.
        //await this.attachOrphanUserWithSub();

        //writing to CVS
        this.csvWriter.writeRecords(this.records)
            .then(() => {
                console.log('CSV file was written successfully');
            })
            .catch((error) => {
                console.error(`Error writing CSV file:`, error);
            });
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
        return  await this.chargebeeService.findAll();
    }

    private async getChargebeeSubscriptionList(nextOffset: any = null, recordsUpdated: number = 0): Promise<void> {
        const options: any = {
            limit: 100, // max
        };

        if(nextOffset) 
            options.offset = nextOffset;

        const subscriptionList: SubscriptionList = await this.chargebeeService.getChargebeeSubscriptions(options);

        subscriptionList.list.forEach((item: SubscriptionListItem ) => {
            SubscriptionSyncService.chargebeeSubs.push(item.subscription);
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
        while(SubscriptionSyncService.chargebeeSubs.length){
            const item: ChargebeeSubscripiton = SubscriptionSyncService.chargebeeSubs.pop();
            console.log(`Remaining ChargebeeSubs:  ${SubscriptionSyncService.chargebeeSubs.length}`);
            const subExists: SubscriptionWithUserInfo = await this.prismaService.subscription.findUnique({
                where: { chargebee_id: item.id },
                include: {
                    user: true
                }
            });

            if (subExists) {
                await this.updateSingleSubscription(item, subExists);
            } else {
                SubscriptionSyncService.orphanUserSubs.push(item);    
            }
        }
    }

    private async updateSingleSubscription(chargebeeData: ChargebeeSubscripiton, subsWithUserInfo: SubscriptionWithUserInfo): Promise<void> {

      
        const isChargebeeSubDataValid = this.validateChargebeeSubData(chargebeeData);

        if(!isChargebeeSubDataValid)
            return;

        subsWithUserInfo.start_date = new Date(chargebeeData.current_term_start * 1000);
                
        subsWithUserInfo.next_billing_date = new Date(chargebeeData.next_billing_at * 1000);
                
        subsWithUserInfo.end_date = new Date(chargebeeData.current_term_end * 1000);
        
        const priceIds: string[] = chargebeeData.subscription_items.map(
            (item: any) => item.item_price_id,
        );

        const itemPriceId: string = priceIds.find(
            (item) => !item.includes('Roaming'),
        );

        const addOns: string = priceIds.find(
            (item: string) => !item.includes('Plan'),
        );

        const { item_id }: ChargebeePlanPrice = SubscriptionSyncService.chargebeePlanPrices.find(
            (element: ChargebeePlanPrice) =>
              element.price_id === itemPriceId,
        );
               
        const allAccessType: string = this.getTypeOfAllAccess(
            SubscriptionSyncService.chargebeePlanPrices,
            priceIds,
        );

        if(chargebeeData?.coupons?.length){
            subsWithUserInfo.coupon = chargebeeData.coupons[0].coupon_id;
        }

        subsWithUserInfo.item = item_id;
        subsWithUserInfo.price_ids = priceIds;
        subsWithUserInfo.all_access = allAccessType;

                                       
        // Update the existing subscription
        const updatedSubscription: SubscriptionWithUserInfo  = await this.prismaService.subscription.update({
            where: { chargebee_id: chargebeeData.id },
            data: {
               start_date: subsWithUserInfo.start_date,
               next_billing_date: subsWithUserInfo.next_billing_date,
               end_date: subsWithUserInfo.end_date,
               item: subsWithUserInfo.item,
               price_ids: subsWithUserInfo.price_ids,
               all_access: subsWithUserInfo.all_access,
               coupon: subsWithUserInfo?.coupon ?? null, 
            },
            include: {
                user: true
            }
        });


        this.records.push(
            { 
                name:   `${updatedSubscription.user.first_name} ${updatedSubscription.user.last_name}`,
                email:   updatedSubscription.user.email,
                plan:    updatedSubscription.item,
                roaming: addOns ? 'Yes' : 'No',
                coupon:  updatedSubscription.coupon,
                next_billing_date: new Date(updatedSubscription.next_billing_date).toISOString(),
            },
        );
    }

    private async attachOrphanUserWithSub(): Promise<void> {
        const usersWithoutSubs: UserWithoutSubs[] = await this.getUsersWithoutSubscription();

        while(SubscriptionSyncService.orphanUserSubs.length){
            const item: ChargebeeSubscripiton = SubscriptionSyncService.orphanUserSubs.pop();
            usersWithoutSubs.forEach(async (element: UserWithoutSubs) => {
                if(element.chargebee_id === item.customer_id){
                    await this.updateAnOrphanUser(item, element)
                }
            });
        }
    }

    private validateChargebeeSubData(chargebeeSub: ChargebeeSubscripiton): boolean {
        
        if(!chargebeeSub || !Array.isArray(chargebeeSub?.subscription_items) || chargebeeSub?.subscription_items.length === 0){
            console.log( `Invalid chargebee subscription data: Missing or empty subscription_items. user chargebee_id: ${chargebeeSub?.customer_id}`);
            return false;
        }

        if(!chargebeeSub.billing_period_unit){
            console.log(`Invalid chargebee subscription data: Missing billing_period_unit. user chargebee_id: ${chargebeeSub?.customer_id}`);
            return false;
        }

        const hasInvalidItem = chargebeeSub?.subscription_items.some((item: any) => {
            if (!item?.item_price_id) {
              console.log(
                `Invalid chargebee subscription data: Missing item_price_id. user chargebee_id: ${chargebeeSub?.customer_id}`,
              );
              return true;
            }
            return false;
        });

        if(hasInvalidItem)
            return false;

        if(!chargebeeSub?.current_term_start){
            console.log(`Invalid chargebee subscription data: Missing current_term_start. user chargebee_id: ${chargebeeSub?.customer_id}`);    
            return false;
        }

        if(!chargebeeSub?.current_term_end){
           console.log(`Invalid chargebee subscription data: Missing current_term_end. user chargebee_id: ${chargebeeSub?.customer_id}`);
           return false; 
        }

        if(!chargebeeSub?.next_billing_at){
           console.log(`Invalid chargebee subscription data: Missing next_billing_at. user chargebee_id: ${chargebeeSub?.customer_id}`);
           console.log(`Probably no credit card is added with this subscription.`);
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

        const isChargebeeSubDataValid = this.validateChargebeeSubData(chargebeeSub);

        if(!isChargebeeSubDataValid)
            return;

        const subscriptionItems = chargebeeSub.subscription_items;

        const billingPeriod: string = chargebeeSub.billing_period_unit;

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

        const { item_id }: ChargebeePlanPrice = SubscriptionSyncService.chargebeePlanPrices.find(
            (element: ChargebeePlanPrice) => 
                element.price_id === itemPriceId
        );

        const allAccessType: string = this.getTypeOfAllAccess(
            SubscriptionSyncService.chargebeePlanPrices,
            priceIds,
        );

        let coupon: string;

        if(chargebeeSub?.coupons?.length){
            coupon = chargebeeSub.coupons[0].coupon_id;
        }

        const subscriptionInfo =
        await this.prismaService.subscription.create({
          data: {
            chargebee_id: chargebeeSub.id,
            survey_id: SubscriptionSyncService.survey.id,
            studio_id: SubscriptionSyncService.studio.id,
            user_id: orphanUser.user_id,
            item: item_id,
            price_ids: priceIds,
            all_access: allAccessType,
            start_date: startDate,
            end_date: endDate,
            next_billing_date: nextBillingDate,
            billing_period: billingPeriod,
            coupon: coupon ? coupon : null,
          },
          include: {
            studio: true,
            user: { include: { country: true } },
            chargebee: true,
          },
        });

      const isRoaming = !!allAccessType;

      // Track subscription creation event
      await this.analyticsService.track(
        'CREATE_SUB',
        { userId: subscriptionInfo.user_id },
        {
          studio_id: subscriptionInfo.studio_id,
          studio: subscriptionInfo.studio.name,
          plan: subscriptionInfo.chargebee.name,
          plan_cadence: chargebeeSub.billing_period,
          all_access: isRoaming,
          create_date: subscriptionInfo.created_at,
          renewal_date: subscriptionInfo.end_date,
          membership_start_date: subscriptionInfo.start_date,
          country: subscriptionInfo.user.country.name,
        },
      );
                
    }
}