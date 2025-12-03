import { _estimate } from 'chargebee-typescript/lib/resources/estimate';

/** Values Chargebee actually accepts */
export enum BillingAlignmentMode {
  Immediate = 'immediate',
  Delay = 'delay',
  EndOfTerm = 'end_of_term',
}

export enum DiscountType {
  Percentage = 'percentage',
  FixedAmount = 'fixed_amount',
  ItemLevelCoupon = 'coupon',
}

export type CouponId = string;
export type ItemPriceId = string;

/** Address blocks */
export type Address = {
  first_name?: string;
  last_name?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
  phone?: string;
  company?: string;
};

/** Guest customer (used when no customerId yet) 
 * TODO: extend to support customer fields for tax calculation
*/
export type GuestCustomer = {
  first_name?: string;
  last_name?: string;
  email: string;
};

/** Contract term block */
export type ContractTerm = {
  action_at_term_end?: 'renew' | 'cancel' | 'renew_once';
  cancellation_cutoff_period?: number; // days
  billing_cycle?: number; // number of cycles in contract
};

/** Per-item tiered pricing */
export type ItemTier = {
  item_price_id: ItemPriceId;
  starting_unit: number;
  ending_unit?: number | null;
  price: number; // minor units
};

/** Item in the subscription */
export type SubscriptionItem = {
  item_price_id: ItemPriceId;
  quantity?: number;
  unit_price?: number; // minor units
  billing_cycles?: number;
  trial_end?: number; // epoch seconds
  charge_on_event?: 'immediate' | 'subscription_creation' | 'subscription_update' | 'on_event';
  free_quantity?: number;
};

/** Discount at estimate time */
export type PercentageDiscount = {
  type: DiscountType.Percentage;
  percentage: number; // 0..100
  duration_type?: 'one_time' | 'forever' | 'limited_period';
  duration_in_months?: number;
  included_in_mrr?: boolean;
};

export type FixedAmountDiscount = {
  type: DiscountType.FixedAmount;
  amount: number; // minor units
  duration_type?: 'one_time' | 'forever' | 'limited_period';
  duration_in_months?: number;
  included_in_mrr?: boolean;
};

export type CouponDiscount = {
  type: DiscountType.ItemLevelCoupon;
  coupon_id: CouponId;
};

export type Discount = PercentageDiscount | FixedAmountDiscount | CouponDiscount;

/** Extra invoice-level overrides */
export type BillingOverride = {
  invoice_immediately?: boolean;
  invoice_date?: number; // epoch seconds
  terms_to_charge?: number; // cycles
  use_existing_balances?: boolean;
};

/** Optional root subscription knobs */
export type SubscriptionRoot = {
  billing_cycles?: number;
  mandatory_items_to_remove?: string[];
};

/** Final params sent to Chargebee SDK
 * Works for both:
 *  - estimate.create_sub_item_for_customer_estimate(customerId, params)
 *  - estimate.create_sub_item_estimate(params)              // no customerId
 */
export type CreateSubItemEstimateParams = {
  coupon_ids?: CouponId[];
  subscription_items?: SubscriptionItem[];
  discounts?: Discount[];
  item_tiers?: ItemTier[];
  subscription?: SubscriptionRoot;
  shipping_address?: Address;
  billing_address?: Address;
  contract_term?: ContractTerm;
  billing_alignment_mode?: BillingAlignmentMode;
  billing_override?: BillingOverride;
  currency_code?: string;   // important when no customer context
  customer?: GuestCustomer; // only for guest estimates (no customerId yet)
  start_date?: number;      // epoch seconds (optional, root-level)
};

/** Common input fields your app uses */
type CreateItemsEstimateCommon = {
  items: Array<{ id: ItemPriceId; qty?: number; unitPrice?: number }>;
  coupons?: CouponId[];
  billingAddress?: Address;
  shippingAddress?: Address;
  startDate?: Date;
  trialEndEpoch?: number;
  discounts?: Discount[];
  itemTiers?: ItemTier[];
  subscriptionRoot?: SubscriptionRoot;
  contractTerm?: ContractTerm;
  alignmentMode?: BillingAlignmentMode;
  currencyCode?: string; // recommended for guest flow
};

/** One-of input: either existing customerId OR guest customer */
export type CreateItemsEstimateInput =
  | (CreateItemsEstimateCommon & { customerId: string; customer?: never })
  | (CreateItemsEstimateCommon & { customer?: GuestCustomer; customerId?: never });

/** Type alias for create_invoice_for_items estimate params */
export type CreateInvoiceForItemsParams = _estimate.create_invoice_for_items_params;

/** Input for invoice estimate - app-friendly format */
export type CreateInvoiceEstimateInput = {
  customerId: string;
  subscriptionId?: string;
  items: Array<{ id: ItemPriceId; qty?: number; unitPrice?: number; dateFrom?: number; dateTo?: number }>;
  shippingAddress?: Address;
  currencyCode?: string;
  invoiceNote?: string;
  invoiceDate?: number; // epoch seconds
  couponIds?: CouponId[];
  discounts?: Discount[];
};