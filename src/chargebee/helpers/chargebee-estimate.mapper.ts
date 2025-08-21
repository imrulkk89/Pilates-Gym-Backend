import { CreateItemsEstimateInput, CreateSubItemEstimateParams } from "../types";

export function mapToChargebeeParams(
  input: CreateItemsEstimateInput
): CreateSubItemEstimateParams {
  const subscription_items = input.items.map(it => ({
    item_price_id: it.id,
    ...(it.qty != null && { quantity: it.qty }),
    ...(it.unitPrice != null && { unit_price: it.unitPrice }),
    ...(input.trialEndEpoch != null && { trial_end: input.trialEndEpoch }),
  }));

  const params: CreateSubItemEstimateParams = {
    subscription_items,
    ...(input.coupons?.length ? { coupon_ids: input.coupons } : {}),
    ...(input.billingAddress ? { billing_address: input.billingAddress } : {}),
    ...(input.shippingAddress ? { shipping_address: input.shippingAddress } : {}),
    ...(input.discounts?.length ? { discounts: input.discounts } : {}),
    ...(input.itemTiers?.length ? { item_tiers: input.itemTiers } : {}),
    ...(input.subscriptionRoot ? { subscription: input.subscriptionRoot } : {}),
    ...(input.contractTerm ? { contract_term: input.contractTerm } : {}),
    ...(input.alignmentMode ? { billing_alignment_mode: input.alignmentMode } : {}),
    ...(typeof input.invoiceNow === 'boolean'
      ? { billing_override: { invoice_immediately: input.invoiceNow } }
      : {}),
    ...(input.currencyCode ? { currency_code: input.currencyCode } : {}),
    ...(input.customer ? { customer: input.customer } : {}),
    // start_date stays out; set it at call-site if provided
  };

  return params;
}
