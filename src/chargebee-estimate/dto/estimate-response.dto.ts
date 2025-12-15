export interface ShippingAddressResponse {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country: string;
  validation_status: string;
  object: string;
}

export interface SubscriptionEstimateResponse {
  status: string;
  next_billing_at: number;
  object: string;
  currency_code: string;
  shipping_address?: ShippingAddressResponse;
}

export interface LineItemResponse {
  id: string;
  date_from: number;
  date_to: number;
  unit_amount: number;
  quantity: number;
  amount: number;
  pricing_model: string;
  is_taxed: boolean;
  tax_amount: number;
  tax_rate: number;
  object: string;
  customer_id: string;
  description: string;
  entity_type: string;
  entity_id: string;
  discount_amount: number;
  item_level_discount_amount: number;
}

export interface DiscountResponse {
  object: string;
  entity_type: string;
  description: string;
  amount: number;
  entity_id: string;
  discount_percentage?: number;
  discount_type: string;
}

export interface TaxResponse {
  object: string;
  name: string;
  description: string;
  amount: number;
}

export interface LineItemTaxResponse {
  tax_name: string;
  tax_rate: number;
  tax_juris_type: string;
  tax_juris_name: string;
  tax_juris_code: string;
  object: string;
  line_item_id: string;
  tax_amount: number;
  is_partial_tax_applied: boolean;
  taxable_amount: number;
  is_non_compliance_tax: boolean;
}

export interface LineItemDiscountResponse {
  object: string;
  line_item_id: string;
  discount_type: string;
  discount_amount: number;
  coupon_id: string;
  entity_id: string;
}

export interface InvoiceEstimateResponse {
  recurring: boolean;
  date: number;
  price_type: string;
  sub_total: number;
  total: number;
  credits_applied: number;
  amount_paid: number;
  amount_due: number;
  object: string;
  customer_id: string;
  line_items: LineItemResponse[];
  discounts?: DiscountResponse[];
  taxes: TaxResponse[];
  line_item_taxes: LineItemTaxResponse[];
  line_item_credits: unknown[];
  currency_code: string;
  round_off_amount: number;
  line_item_discounts: LineItemDiscountResponse[];
}

export interface EstimateResponse {
  created_at: number;
  object: string;
  subscription_estimate: SubscriptionEstimateResponse;
  invoice_estimate: InvoiceEstimateResponse;
  next_invoice_estimate: Record<string, unknown>;
}
