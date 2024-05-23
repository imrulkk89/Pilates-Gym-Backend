import { Injectable } from '@nestjs/common';
import { ChargebeeInfo, User } from '@prisma/client';
import { link } from 'fs';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class WebhookService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  async subscriptionRenewal(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;
      const cardData = data.card;
      const invoiceData = data.invoice;

      const subscriptionItems = subscriptionData.subscription_items;
      const priceIds: string[] = [];

      subscriptionItems.forEach((item: any) => {
        priceIds.push(item.item_price_id);
      });

      let subscription: any = await this.prismaService.subscription.findUnique({
        where: { chargebee_id: subscriptionData.id },
        include: {
          scheduled_changes: true,
        },
      });

      if(!subscription)
        return;

      subscription = await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.id },
        data: {
          item: subscription.scheduled_changes.length
            ? subscription.scheduled_changes.find(
                (change: any) => change.old_item !== 'Roaming',
              ).new_item
            : subscription.item,
          price_ids: priceIds,
          start_date: new Date(subscriptionData.current_term_start * 1000),
          end_date: new Date(subscriptionData.current_term_end * 1000),
          activated_date: new Date(subscriptionData.activated_at * 1000),
          next_billing_date: new Date(subscriptionData.next_billing_at * 1000),
          credits_used: 0, // reset credits used on renewal
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
          user: { include: { country: true } },
        },
      });

      const currentPlan: ChargebeeInfo =
        await this.prismaService.chargebeeInfo.findUnique({
          where: { item_id: subscription.item },
        });

      const user: User = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          card_type: cardData.card_type,
          masked_card_number: cardData.masked_number,
          card_exp_month: cardData.expiry_month,
          card_exp_year: cardData.expiry_year,
          regular_credits: currentPlan.total_class,
        },
      });

      await this.analyticsService.track(
        'RENEW_SUB',
        { userId: user.id },
        {
          studio_id: subscription.studio_id,
          studio: subscription.studio.name,
          plan: subscription.chargebee.name,
          plan_cadence: subscription.billing_period,
          all_access: !!subscription.price_ids.find((item: string) =>
            item.includes('Roaming'),
          ),
          activated_date: subscription.activated_date,
          membership_end_date: subscription.end_date,
          membership_start_date: subscription.start_date,
          country: subscription.user.country.name,
          amount: invoiceData.sub_total,
          invoice_number: invoiceData.id,
          member: user.email,
          products: priceIds,
        },
      );

      // Update user-level membership status and plan in Segment identify
      await this.analyticsService.identify(user.id, {
        membership_status: SubscriptionStatus.ACTIVE,
        plan: subscription.chargebee.name,
        // Handle all-access downgrade
        all_access: !!subscription.price_ids.find((item: string) =>
          item.includes('Roaming'),
        ),
      });
    
      await this.prismaService.invoice.upsert({
        where: { chargebee_id: invoiceData.id },
        update: {
          user_id: user.id,
          subscription_id: subscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoiceData.sub_total,
          masked_card_number: cardData.masked_number,
          currency_code: invoiceData.currency_code,
          date_from: new Date(invoiceData.line_items[0].date_from * 1000),
          date_to: new Date(invoiceData.line_items[0].date_to * 1000),
          paid_date: invoiceData?.paid_at ? new Date(invoiceData.paid_at * 1000) : null,
          status: invoiceData.status,
          description: currentPlan.name,
          tax: invoiceData.tax,
        },
        create: {
          chargebee_id: invoiceData.id,
          user_id: user.id,
          subscription_id: subscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoiceData.sub_total,
          masked_card_number: cardData.masked_number,
          currency_code: invoiceData.currency_code,
          date_from: new Date(invoiceData.line_items[0].date_from * 1000),
          date_to: new Date(invoiceData.line_items[0].date_to * 1000),
          paid_date: invoiceData?.paid_at ? new Date(invoiceData.paid_at * 1000) : null,
          status: invoiceData.status,
          description: currentPlan.name,
          tax: invoiceData.tax,
        },
      });


      if(invoiceData.status !== 'paid'){

        const transactionData = [];
        const dunningAttempts = invoiceData.dunning_attempts;

        dunningAttempts.forEach( (item: any) => {
          transactionData.push({
            invoice_no: invoiceData.id,            
            chargebee_id: item.transaction_id,
            status: item.txn_status,
            amount_due: invoiceData.amount_due,
            tax: invoiceData?.tax || null,
            due_date: new Date(invoiceData.due_date * 1000),
            retry_date: new Date(item.created_at * 1000),
            next_retry_date: invoiceData?.next_retry_at ? new Date(invoiceData.next_retry_at * 1000) : null,
          });
        });

        transactionData.forEach(async (item: any) => {
          await this.prismaService.transaction.upsert({
            where: { chargebee_id: item.chargebee_id },
            update: {
              invoice_no: item.invoice_no,
              status: item.status,
              amount_due: item.amount_due,
              tax: item.tax,
              due_date: item.due_date,
              next_retry_date: item.next_retry_date
            },
            create: {
              chargebee_id: item.chargebee_id,
              invoice_no: item.invoice_no,
              status: item.status,
              amount_due: item.amount_due,
              tax: item.tax,
              due_date: item.due_date,
              next_retry_date: item.next_retry_date
            }
          });
        });  

      }

      return;

    } catch (error) {
      console.log(error);
      return;
    }
  }

  async subscriptionCancelled(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;
      /*const cardData = data.card; */

      const subscription = await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.id },
        data: {
          status: SubscriptionStatus.CANCELED,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: true,
        },
      });

      const user = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          regular_credits: 0,
        },
      });

      const isRoaming =
        subscription?.price_ids.includes('Roaming-AUD-Monthly') ||
        subscription?.price_ids.includes('Roaming-AUD-Yearly');

      await this.analyticsService.track(
        'SUB_CANCELLED',
        { userId: user.id },
        {
          studio_id: subscription.studio_id,
          studio: subscription.studio.name,
          plan: subscription.chargebee.name,
          plan_cadence: subscription.billing_period,
          all_access: isRoaming,
          cancel_date: new Date(),
          membership_end_date: subscription.end_date,
          membership_start_date: subscription.start_date,
          country: subscription.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(user.id, {
        membership_status: SubscriptionStatus.CANCELED,
      });

      return;
    } catch (error) {
      console.log(error);
      return;
    }
  }
}
