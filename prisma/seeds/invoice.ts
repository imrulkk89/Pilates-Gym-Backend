export default async function makeInvoice(
  user: any,
  invoice: any,
  subscription: any,
  priceIds: string[],
  card: any,
) {
  return {
    chargebee_id: invoice.id,
    user_id: user.id,
    subscription_id: subscription.chargebee_id,
    price_ids: priceIds,
    sub_total: invoice.sub_total,
    masked_card_number: card.masked_number,
    currency_code: invoice.currency_code,
    date_from: new Date(invoice.line_items[0].date_from * 1000),
    date_to: new Date(invoice.line_items[0].date_to * 1000),
    paid_date: new Date(invoice.paid_at * 1000),
    status: invoice.status,
    description: 'Casual Plan',
    tax: invoice.tax,
  };
}
