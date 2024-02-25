enum SubscriptionStatus {
  future = 'future',
  in_trial = 'in_trial',
  active = 'active',
  non_renewing = 'non_renewing',
  paused = 'paused',
  cancelled = 'cancelled',
  transferred = 'transferred',
}

enum SubscriptionCancelReason {
  not_paid = 'not_paid',
  no_card = 'no_card',
  fraud_review_failed = 'fraud_review_failed',
  non_compliant_eu_customer = 'non_compliant_eu_customer',
  tax_calculation_failed = 'tax_calculation_failed',
  currency_incompatible_with_gateway = 'currency_incompatible_with_gateway',
  non_compliant_customer = 'non_compliant_customer',
}

enum SubscriptionChannel {
  web = 'web',
  app_store = 'app_store',
  play_store = 'play_store',
}

enum SubscriptionFreePeriodUnit {
  day = 'day',
  week = 'week',
  month = 'month',
  year = 'year',
}

enum SubscriptionItemType {
  plan = 'plan',
  addon = 'addon',
  charge = 'charge',
}

enum SubscriptionItemChargeOnEvent {
  subscription_creation = 'subscription_creation',
  subscription_trial_start = 'subscription_trial_start',
  plan_activation = 'plan_activation',
  subscription_activation = 'subscription_activation',
  contract_termination = 'contract_termination',
}

enum SubscriptionItemChargeOnOption {
  immediately = 'immediately',
  on_event = 'on_event',
}

enum SubscriptionItemProrationType {
  full_term = 'full_term',
  partial_term = 'partial_term',
  none = 'none',
}

type SubscriptionItem = {
  item_price_id: string;
  item_type: keyof typeof SubscriptionItemType;
  quantity?: number;
  quantity_in_decimal?: number;
  unit_price?: number;
  unit_price_in_decimal?: string;
  amount?: number;
  amount_in_decimal?: string;
  free_quantity?: number;
  free_quantity_in_decimal?: string;
  trial_end?: number;
  billing_cycles?: number;
  service_period_days?: number;
  charge_on_event?: keyof typeof SubscriptionItemChargeOnEvent;
  charge_once?: string;
  charge_on_option?: SubscriptionItemChargeOnOption;
  proration_type?: SubscriptionItemProrationType;
};

type SubscriptionItemTiers = {
  item_price_id: string;
  starting_unit: number;
  ending_unit?: number;
  price: number;
  starting_unit_in_decimal?: string;
  ending_unit_in_decimal?: string;
  price_in_decimal?: string;
  index: number;
};

type SubscriptionChargedItems = {
  item_price_id: string;
  last_charged_at: number;
};

type SubscriptionCoupons = {
  coupon_id: string;
  apply_till?: number;
  applied_count: number;
  coupon_code: string;
};

enum SubscriptionShippingAddressValidationStatus {
  not_validated = 'not_validated',
  valid = 'valid',
  partially_valid = 'partially_valid',
  invalid = 'invalid',
}

type SubscriptionShippingAddress = {
  first_name?: string;
  last_name?: string;
  email?: string;
  company?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  line3?: string;
  city?: string;
  state_code?: string;
  state?: string;
  country?: string;
  zip?: string;
  validation_status?: keyof typeof SubscriptionShippingAddressValidationStatus;
  index: number;
};

enum SubscriptionReferralInfoRewardStatus {
  pending = 'pending',
  paid = 'paid',
  invalid = 'invalid',
}

enum SubscriptionReferralInfoReferralSystem {
  referral_candy = 'referral_candy',
  referral_saasquatch = 'referral_saasquatch',
  friendbuy = 'friendbuy',
}

enum SubscriptionReferralInfoFriendOfferType {
  none = 'none',
  coupon = 'coupon',
  coupon_code = 'coupon_code',
}

enum SubscriptionReferralInfoReferrerRewardType {
  none = 'none',
  referral_direct_reward = 'referral_direct_reward',
  custom_promotional_credit = 'custom_promotional_credit',
  custom_revenue_percent_based = 'custom_revenue_percent_based',
}

enum SubscriptionReferralInfoNotifyReferralSystem {
  none = 'none',
  first_paid_conversion = 'first_paid_conversion',
  all_invoices = 'all_invoices',
}

type SubscriptionReferralInfo = {
  referral_code?: string;
  coupon_code?: string;
  referrer_id?: string;
  external_reference_id?: string;
  reward_status?: SubscriptionReferralInfoRewardStatus;
  referral_system?: SubscriptionReferralInfoReferralSystem;
  account_id: string;
  campaign_id: string;
  external_campaign_id?: string;
  friend_offer_type?: keyof typeof SubscriptionReferralInfoFriendOfferType;
  referrer_reward_type?: keyof typeof SubscriptionReferralInfoReferrerRewardType;
  notify_referral_system?: keyof typeof SubscriptionReferralInfoNotifyReferralSystem;
  destination_url?: string;
  post_purchase_widget_enabled: boolean;
};

enum SubscriptionContactTermStatus {
  active = 'active',
  completed = 'completed',
  cancelled = 'cancelled',
  terminated = 'terminated',
}

enum SubscriptionContactTermActionAtTermEnd {
  renew = 'renew',
  evergreen = 'evergreen',
  cancel = 'cancel',
  renew_once = 'renew_once',
}

type SubscriptionContractTerm = {
  id: string;
  status: keyof typeof SubscriptionContactTermStatus;
  contract_start: number;
  contract_end: number;
  billing_cycle: number;
  action_at_term_end: keyof typeof SubscriptionContactTermActionAtTermEnd;
  total_contract_value: number;
  total_contract_value_before_tax: number;
  cancellation_cutoff_period?: number;
  created_at: number;
  subscription_id: string;
  remaining_billing_cycles?: number;
};

enum SubscriptionDiscountsType {
  fixed_amount = 'fixed_amount',
  percentage = 'percentage',
}

enum SubscriptionDiscountsDurationType {
  one_time = 'one_time',
  forever = 'forever',
  limited_period = 'limited_period',
}

enum SubscriptionDiscountsPeriodUnit {
  day = 'day',
  week = 'week',
  month = 'month',
  year = 'year',
}

enum SubscriptionDiscountsApplyOn {
  invoice_amount = 'invoice_amount',
  specific_item_price = 'specific_item_price',
}

type SubscriptionDiscounts = {
  id: string;
  invoice_name?: string;
  type: keyof typeof SubscriptionDiscountsType;
  percentage?: number;
  amount?: number;
  currency_code?: string;
  duration_type: keyof typeof SubscriptionDiscountsDurationType;
  period?: number;
  period_unit?: keyof typeof SubscriptionDiscountsPeriodUnit;
  included_in_mrr: boolean;
  apply_on: keyof typeof SubscriptionDiscountsApplyOn;
  item_price_id?: string;
  created_at: number;
  apply_till?: number;
  applied_count?: number;
  coupon_id: string;
  index: number;
};

export type Subscription = {
  id: string;
  currency_code: string;
  start_date?: number;
  trial_end?: number;
  remaining_billing_cycles?: number;
  po_number?: string;
  plan_quantity_in_decimal?: string;
  plan_unit_price_in_decimal?: string;
  customer_id: string;
  status: keyof typeof SubscriptionStatus;
  trial_start?: string;
  trial_end_action?: string;
  current_term_start?: number;
  current_term_end?: number;
  next_billing_at?: number;
  created_at?: number;
  started_at?: number;
  activated_at?: number;
  contract_term_billing_cycle_on_renewal?: number;
  override_relationship?: boolean;
  pause_date?: number;
  resume_date?: number;
  cancelled_at?: number;
  cancel_reason?: keyof typeof SubscriptionCancelReason;
  created_from_ip?: string;
  resource_version?: number;
  updated_at?: number;
  has_scheduled_advance_invoices: boolean;
  has_scheduled_changes: boolean;
  payment_source_id?: string;
  plan_free_quantity_in_decimal?: string;
  plan_amount_in_decimal?: string;
  cancel_schedule_created_at?: number;
  channel?: keyof typeof SubscriptionChannel;
  net_term_days?: number;
  active_id?: string;
  due_invoices_count?: number;
  due_since?: number;
  total_dues?: number;
  mrr?: number;
  exchange_rate?: number;
  base_currency_code?: string;
  invoice_notes?: string;
  metadata?: JSON;
  changes_scheduled_at?: number;
  cancel_reason_code?: string;
  free_period?: number;
  free_period_unit?: keyof typeof SubscriptionFreePeriodUnit;
  create_pending_invoices?: boolean;
  auto_close_invoices?: boolean;
  business_entity_id?: string;
  subscription_items?: SubscriptionItem;
  item_tiers?: SubscriptionItemTiers;
  charged_items?: SubscriptionChargedItems;
  coupons?: SubscriptionCoupons;
  shipping_address?: SubscriptionShippingAddress;
  referral_info?: SubscriptionReferralInfo;
  contract_term?: SubscriptionContractTerm;
  discounts?: SubscriptionDiscounts;
};
