import { Injectable } from '@nestjs/common';
import { ChargebeeInfo, User } from '@prisma/client';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
/* import { CreateInvoiceDto } from './dto/create-invoice.dto'; 
import { UpdateInvoiceDto } from './dto/update-invoice.dto'; */

@Injectable()
export class InvoiceService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
  ) {}
  /*  create(createInvoiceDto: CreateInvoiceDto) {
    return 'This action adds a new invoice';
  } */

  findAllTransactions(userId: string) {
    return this.prismaService.invoice.findMany({
      where: { user_id: userId },
      include: {
        user: true,
        transaction: true,
      },
      orderBy: {
        created_at: 'desc',
      },
    });
  }

  findAllPendingTransactions(userId: string) {
    return this.prismaService.invoice.findMany({
      where: { user_id: userId, status: 'payment_due' },
      include: {
        user: true,
      },
      orderBy: {
        created_at: 'desc',
      },
    });
  }

  async getInvoicePdf(invoice_id: string) {
    const { download } = await this.chargebeeService.getInvoicePdf(invoice_id);
    return download;
  }

  /**
   * Creates or updates an invoice
   * @param {any} invoice - the invoice object from Chargebee
   * @param {any} chargebeeCustomer - the customer object from Chargebee
   * @param {any} subscription - the subscription object from Prisma
   * @param {any} card - the card object from Chargebee
   */
  async createOrUpdate(invoice, chargebeeCustomer, subscription, card) {
    const user: User = await this.prismaService.user.findUnique({
      where: { chargebee_id: chargebeeCustomer.id },
    });

    const priceIds: string[] = [];

    subscription.subscription_items.forEach((item: any) => {
      priceIds.push(item.item_price_id);
    });

    const currentPlan: ChargebeeInfo =
      await this.prismaService.chargebeeInfo.findUnique({
        where: { item_id: subscription.item },
      });

    await this.prismaService.invoice.upsert({
      where: { chargebee_id: invoice.id },
      update: {
        user_id: user.id,
        subscription_id: subscription.chargebee_id,
        price_ids: priceIds,
        sub_total: invoice.sub_total,
        masked_card_number: card.masked_number,
        currency_code: invoice.currency_code,
        date_from: new Date(invoice.line_items[0].date_from * 1000),
        date_to: new Date(invoice.line_items[0].date_to * 1000),
        paid_date: invoice.paid_at ? new Date(invoice.paid_at * 1000) : null,
        status: invoice.status,
        description: currentPlan.name,
        tax: invoice.tax,
      },
      create: {
        chargebee_id: invoice.id,
        user_id: user.id,
        subscription_id: subscription.chargebee_id,
        price_ids: priceIds,
        sub_total: invoice.sub_total,
        masked_card_number: card.masked_number,
        currency_code: invoice.currency_code,
        date_from: new Date(invoice.line_items[0].date_from * 1000),
        date_to: new Date(invoice.line_items[0].date_to * 1000),
        paid_date: invoice.paid_at ? new Date(invoice.paid_at * 1000) : null,
        status: invoice.status,
        description: currentPlan.name,
        tax: invoice.tax,
      },
    });
  }

  /**
   * Creates or updates a transaction for an invoice
   * @param {any} invoice - the invoice object from Chargebee
   * @param {any} transactionItem - the linked_payment object from Chargebee
   */
  async createOrUpdateTransaction(invoice, transactionItem) {
    await this.prismaService.transaction.upsert({
      where: { chargebee_id: transactionItem.txn_id },
      update: {
        invoice_no: invoice.id,
        status: transactionItem.txn_status,
        amount_due: transactionItem.txn_amount,
        due_date: new Date(invoice.due_date * 1000),
        retry_date: new Date(invoice.date * 1000),
        next_retry_date: invoice.next_retry_at
          ? new Date(invoice.next_retry_at * 1000)
          : null,
      },
      create: {
        chargebee_id: transactionItem.txn_id,
        invoice_no: invoice.id,
        status: transactionItem.txn_status,
        amount_due: transactionItem.txn_amount,
        due_date: new Date(invoice.due_date * 1000),
        retry_date: new Date(invoice.date * 1000),
        next_retry_date: invoice.next_retry_at
          ? new Date(invoice.next_retry_at * 1000)
          : null,
      },
    });
  }

  /* update(id: number, updateInvoiceDto: UpdateInvoiceDto) {
    return `This action updates a #${id} invoice`;
  }

  remove(id: number) {
    return `This action removes a #${id} invoice`;
  } */
}
