import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Invoice, User } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { KisiService } from 'src/kisi/kisi.service';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  InvoiceWithAllTransactions,
  InvoiceWithUser,
  InvoiceWithUserSubscription,
} from './types';

@Injectable()
export class InvoiceService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly kisiService: KisiService,
  ) {}
  /*  create(createInvoiceDto: CreateInvoiceDto) {
    return 'This action adds a new invoice';
  } */

  findAllTransactions(userId: string): Promise<InvoiceWithAllTransactions[]> {
    return this.prismaService.invoice.findMany({
      where: { user_id: userId },
      include: {
        user: true,
        transaction: true,
        booking: {
          include: {
            class: { include: { class_type: true } },
            studio: true,
          },
        },
      },
      orderBy: {
        created_at: 'desc',
      },
    });
  }

  findAllPendingTransactions(userId: string): Promise<InvoiceWithUser[]> {
    return this.prismaService.invoice.findMany({
      where: {
        user_id: userId,
        status: 'payment_due',
        subscription_id: { not: null },
      },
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

  async findById(invoiceId: string): Promise<Invoice> {
    return await this.prismaService.invoice.findUnique({
      where: { id: invoiceId },
    });
  }

  /**
   * Creates or updates an invoice
   * @param {any} invoice - the invoice object from Chargebee
   * @param {any} transaction - [Optional] the transaction object from Chargebee
   * @param {any} creditNote - [Optional] the refund object from Chargebee
   */
  async createOrUpdate(
    invoice: any,
    transaction?: any,
    creditNote?: any,
  ): Promise<InvoiceWithUserSubscription> {
    const user: User = await this.prismaService.user.findUnique({
      where: { chargebee_id: invoice.customer_id },
    });

    if (!user) {
      throw new Error(
        `No user (chargebee_id: ${invoice.customer_id}) found. Invoice not saved.`,
      );
    }

    // Price IDs can be retrieved from invoice.line_items.entity_id
    // entity_id can be null for adhoc charges
    const priceIds: string[] = invoice.line_items
      .map((item: any) => item.entity_id)
      .filter((i: string | null) => !!i);

    // Plan name can be retrieved from invoice.line_items.description
    const description: string = invoice.line_items[0]?.description;

    const commonData: any = {
      user_id: user.id,
      subscription_id: invoice.subscription_id ?? null,
      price_ids: priceIds,
      sub_total: invoice.sub_total,
      currency_code: invoice.currency_code,
      masked_card_number:
        transaction?.masked_card_number ?? user.masked_card_number,
      date_from: new Date(invoice.line_items[0].date_from * 1000),
      date_to: new Date(invoice.line_items[0].date_to * 1000),
      paid_date: invoice.paid_at ? new Date(invoice.paid_at * 1000) : null,
      status: invoice.status,
      description,
      tax: invoice.tax,
    };

    if (creditNote) {
      commonData.refunded_amount = creditNote.amount_refunded;
    }

    const invoiceData = await this.prismaService.invoice.upsert({
      where: { chargebee_id: invoice.id },
      update: commonData,
      create: {
        chargebee_id: invoice.id,
        ...commonData,
      },
      include: {
        user: {
          include: {
            subscription: {
              include: { studio: true },
            },
          },
        },
      },
    });

    const allTaxes = invoice?.taxes;

    if (allTaxes && allTaxes.length > 0) {
      for (const taxItem of allTaxes) {
        await this.prismaService.taxDetails.create({
          data: {
            invoice_id: invoiceData.id,
            name: taxItem.name,
            amount: taxItem.amount.split('@')[1],
          },
        });
      }
    }

    return invoiceData;
  }

  /**
   * Creates or updates a transaction for an invoice
   * @param {any} invoice - the invoice object from Chargebee
   * @param {any} transactionItem - the linked_payment object from Chargebee
   */
  async createOrUpdateTransaction(
    invoice: any,
    transactionItem: any,
    options: {
      isAutomatic?: boolean;
      isRetry?: boolean;
      transactionType?: string;
    } = {},
  ) {
    let type = options?.transactionType;
    let is_retry = options?.isRetry;

    if (!type) {
      const transaction = await this.chargebeeService.getTransaction(
        transactionItem.txn_id,
      );

      type = transaction?.type;
    }

    if (!is_retry) {
      // Check invoice.dunning_attempts to decide if transaction is an automated retry
      is_retry = invoice.dunning_attempts.some(
        (attempt: any) =>
          attempt.transaction_id ===
          (transactionItem.txn_id ?? transactionItem.id),
      );
    }

    const commonData: any = {
      invoice_no: invoice.id,
      status: transactionItem.txn_status ?? transactionItem.status,
      type: type ?? null,
      amount_due: transactionItem.txn_amount ?? transactionItem.amount,
      due_date: new Date(invoice.due_date * 1000),
      retry_date: new Date(
        (transactionItem.txn_date ?? transactionItem.date) * 1000,
      ),
      next_retry_date: invoice.next_retry_at
        ? new Date(invoice.next_retry_at * 1000)
        : null,
    };

    if (options?.isAutomatic !== null || options?.isAutomatic !== undefined) {
      commonData.is_automatic = options.isAutomatic;
    }

    await this.prismaService.transaction.upsert({
      where: { chargebee_id: transactionItem.txn_id ?? transactionItem.id },
      update: commonData,
      create: {
        chargebee_id: transactionItem.txn_id ?? transactionItem.id,
        is_retry: options?.isRetry ?? null,
        ...commonData,
      },
    });
  }

  async retryPayment(invoiceId: string): Promise<Invoice> {
    const pendingInvoice = await this.findById(invoiceId);

    try {
      const { invoice, transaction } = await this.chargebeeService.retryPayment(
        pendingInvoice.chargebee_id,
      );

      const updatedInvoice = await this.createOrUpdate(invoice);

      // Save transaction
      const txn = invoice.linked_payments.find(
        (item: any) => item.txn_id === transaction.id,
      );
      await this.createOrUpdateTransaction(invoice, txn, {
        isAutomatic: false,
        isRetry: true,
      });

      try {
        await this.kisiService.updateUserAccess(
          updatedInvoice.user.kisi_id,
          true,
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Retry Payment - Kisi error')
          .captureException(error);
      }

      return updatedInvoice;
    } catch (error) {
      throw new HttpException(
        error?.message ?? 'Retry payment failed',
        HttpStatus.BAD_REQUEST,
        { cause: error },
      );
    }
  }

  /* update(id: number, updateInvoiceDto: UpdateInvoiceDto) {
    return `This action updates a #${id} invoice`;
  }

  remove(id: number) {
    return `This action removes a #${id} invoice`;
  } */
}
