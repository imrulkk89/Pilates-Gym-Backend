import { toTimestampInSeconds } from 'src/helpers/date-converters';
import {
  CreateInvoiceEstimateInput,
  CreateInvoiceForItemsParams,
  CreateItemsEstimateInput,
  CreateSubItemEstimateParams,
} from '../types';

export function mapToChargebeeParams(
  input: CreateItemsEstimateInput,
): CreateSubItemEstimateParams {
  const subscription_items = input.items.map((it) => ({
    item_price_id: it.id,
    ...(it.qty != null && { quantity: it.qty }),
    ...(it.unitPrice != null && { unit_price: it.unitPrice }),
    ...(input.trialEndEpoch != null && { trial_end: input.trialEndEpoch }),
  }));

  const params: CreateSubItemEstimateParams = {
    subscription_items,
    ...(input.coupons?.length ? { coupon_ids: input.coupons } : {}),
    ...(input.billingAddress ? { billing_address: input.billingAddress } : {}),
    ...(input.shippingAddress
      ? { shipping_address: input.shippingAddress }
      : {}),
    ...(input.discounts?.length ? { discounts: input.discounts } : {}),
    ...(input.alignmentMode
      ? { billing_alignment_mode: input.alignmentMode }
      : {}),
    ...(input.currencyCode ? { currency_code: input.currencyCode } : {}),
    ...(input.customer ? { customer: input.customer } : {}),
    ...(input.startDate
      ? { start_date: toTimestampInSeconds(input.startDate) }
      : {}),
  };

  return params;
}

export function chargebeeInvoiceEstimateParams(
  input: CreateInvoiceEstimateInput,
): CreateInvoiceForItemsParams {
  const item_prices = [
    {
      item_price_id: input.item.id,
      ...(input.item.unitPrice != null && { unit_price: input.item.unitPrice }),
      ...(input.item.dateFrom != null && {
        date_from: toTimestampInSeconds(input.item.dateFrom),
      }),
      ...(input.item.dateTo != null && {
        date_to: toTimestampInSeconds(input.item.dateTo),
      }),
    },
  ];

  const params: CreateInvoiceForItemsParams = {
    invoice: {
      customer_id: input.customerId,
      ...(input.subscriptionId && { subscription_id: input.subscriptionId }),
    },
    item_prices,
    ...(input.shippingAddress
      ? { shipping_address: input.shippingAddress }
      : {}),
    ...(input.currencyCode ? { currency_code: input.currencyCode } : {}),
    ...(input.invoiceNote ? { invoice_note: input.invoiceNote } : {}),
    ...(input.invoiceDate ? { invoice_date: input.invoiceDate } : {}),
    ...(input.couponIds?.length ? { coupon_ids: input.couponIds } : {}),
    ...(input.discounts?.length ? { discounts: input.discounts as any } : {}),
  };

  return params;
}
