import { PrismaClient } from '@pronto-pilates/pronto-database';

export default async function createTransaction(
  invoiceId: string,
  invoice: any,
  transaction: any,
  prisma: PrismaClient,
) {
  await prisma.transaction.create({
    data: {
      chargebee_id: transaction.txn_id,
      invoice_no: invoiceId,
      status: transaction.txn_status,
      type: 'payment',
      amount_due: transaction.txn_amount,
      due_date: new Date(invoice.due_date * 1000),
      retry_date: new Date(transaction.txn_date * 1000),
      next_retry_date: invoice.next_retry_at
        ? new Date(invoice.next_retry_at * 1000)
        : null,
    },
  });
}
