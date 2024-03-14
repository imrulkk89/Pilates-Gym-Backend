import { Injectable } from '@nestjs/common';
import { ChargebeeInfo, Subscription, User } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class WebhookService {
  constructor(private readonly prismaService: PrismaService) {}

  async subscriptionRenewal(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;
      const cardData = data.card;
      const invoiceData = data.invoice;

      const subscription: Subscription =
        await this.prismaService.subscription.update({
          where: { chargebee_id: subscriptionData.id },
          data: {
            start_date: new Date(subscriptionData.current_term_start * 1000),
            end_date: new Date(subscriptionData.current_term_end * 1000),
            activated_date: new Date(subscriptionData.activated_at * 1000),
            next_billing_date: new Date(
              subscriptionData.next_billing_at * 1000,
            ),
          },
        });

      const chargebeeInfo: ChargebeeInfo[] = await this.prismaService.chargebeeInfo.findMany();

      const currentPlan: ChargebeeInfo = chargebeeInfo.find(
        (item: ChargebeeInfo) => item.item_id === subscription.item,
      );

      const user: User = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          card_type: cardData.card_type,
          masked_card_number: cardData.masked_number,
          card_exp_month: cardData.expiry_month,
          card_exp_year: cardData.expiry_year,
          regular_credits: currentPlan.total_class
        },
      });

      const priceIds: string[] = [];

      invoiceData.line_items.forEach((item: any) => {
        priceIds.push(item.entity_id);
      });

     

      return await this.prismaService.invoice.create({
        data: {
          chargebee_id: invoiceData.id,
          user_email: user.email,
          subscription_id: subscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoiceData.sub_total,
          masked_card_number: cardData.masked_number,
          currency_code: invoiceData.currency_code,
          date_from: new Date(invoiceData.line_items[0].date_from * 1000),
          date_to: new Date(invoiceData.line_items[0].date_to * 1000),
          paid_date: new Date(invoiceData.paid_at * 1000),
          status: invoiceData.status,
          description: currentPlan.name,
        },
      });
    } catch (error) {
      console.log(error);
      return;
    }
  }
}
