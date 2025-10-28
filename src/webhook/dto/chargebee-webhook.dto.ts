import {
  IsString,
  IsNumber,
  IsBoolean,
  ValidateNested,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';

class BillingAddressDTO {
  @IsString()
  @IsOptional()
  country?: string;

  @IsString()
  @IsOptional()
  validation_status?: string;

  @IsString()
  object: string = 'billing_address';
}

class PaymentMethodDTO {
  @IsString()
  object: string = 'payment_method';

  @IsString()
  type: string;

  @IsString()
  reference_id: string;

  @IsString()
  gateway: string;

  @IsString()
  gateway_account_id: string;

  @IsString()
  status: string;
}

class CustomerBalanceDTO {
  @IsNumber()
  @IsOptional()
  promotional_credits?: number;

  @IsNumber()
  @IsOptional()
  excess_payments?: number;

  @IsNumber()
  @IsOptional()
  refundable_credits?: number;

  @IsNumber()
  @IsOptional()
  unbilled_charges?: number;

  @IsString()
  object: string = 'customer_balance';

  @IsString()
  currency_code: string;

  @IsString()
  balance_currency_code: string;
}

export class CustomerDTO {
  @IsString()
  id: string;

  @IsString()
  @IsOptional()
  first_name?: string;

  @IsString()
  @IsOptional()
  last_name?: string;

  @IsString()
  email: string;

  @IsString()
  auto_collection: string;

  @IsNumber()
  net_term_days: number;

  @IsBoolean()
  allow_direct_debit: boolean;

  @IsNumber()
  created_at: number;

  @IsString()
  taxability: string;

  @IsNumber()
  updated_at: number;

  @IsString()
  @IsOptional()
  pii_cleared: string;

  @IsString()
  @IsOptional()
  channel: string;

  @IsNumber()
  resource_version: number;

  @IsBoolean()
  deleted: boolean;

  @IsString()
  object: string = 'customer';

  @ValidateNested()
  @Type(() => BillingAddressDTO)
  billing_address: BillingAddressDTO;

  @IsString()
  card_status: string;

  @ValidateNested({ each: true })
  @Type(() => CustomerBalanceDTO)
  balances: CustomerBalanceDTO[];

  @IsNumber()
  promotional_credits: number;

  @IsNumber()
  refundable_credits: number;

  @IsNumber()
  excess_payments: number;

  @IsNumber()
  unbilled_charges: number;

  @IsString()
  preferred_currency_code: string;

  @IsNumber()
  @IsOptional()
  mrr: number;

  @IsString()
  primary_payment_source_id: string;

  @ValidateNested()
  @Type(() => PaymentMethodDTO)
  payment_method: PaymentMethodDTO;

  @IsString()
  @IsOptional()
  cf_home_studio?: string;
}

class SubscriptionItemDTO {
  @IsString()
  item_price_id: string;

  @IsString()
  item_type: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  unit_price: number;

  @IsNumber()
  @IsOptional()
  amount?: number;

  @IsNumber()
  @IsOptional()
  current_term_start?: number;

  @IsNumber()
  @IsOptional()
  current_term_end?: number;

  @IsNumber()
  @IsOptional()
  next_billing_at?: number;

  @IsNumber()
  @IsOptional()
  free_quantity?: number;

  @IsString()
  object: string = 'subscription_item';
}

export class SubscriptionDTO {
  @IsString()
  id: string;

  @IsNumber()
  billing_period: number;

  @IsString()
  billing_period_unit: string;

  @IsString()
  customer_id: string;

  @IsString()
  status: string;

  @IsNumber()
  @IsOptional()
  trial_start?: number;

  @IsNumber()
  @IsOptional()
  trial_end?: number;

  @IsNumber()
  @IsOptional()
  current_term_start?: number;

  @IsNumber()
  @IsOptional()
  current_term_end?: number;

  @IsNumber()
  @IsOptional()
  next_billing_at?: number;

  @IsNumber()
  created_at: number;

  @IsNumber()
  @IsOptional()
  started_at?: number;

  @IsNumber()
  @IsOptional()
  activated_at?: number;

  @IsNumber()
  updated_at: number;

  @IsBoolean()
  has_scheduled_changes: boolean;

  @IsString()
  @IsOptional()
  channel: string;

  @IsNumber()
  resource_version: number;

  @IsBoolean()
  deleted: boolean;

  @IsString()
  object: string = 'subscription';

  @IsString()
  currency_code: string;

  @ValidateNested({ each: true })
  @Type(() => SubscriptionItemDTO)
  subscription_items: SubscriptionItemDTO[];

  @IsNumber()
  due_invoices_count: number;

  @IsNumber()
  mrr: number;

  @IsString()
  @IsOptional()
  cf_home_studio?: string;

  @IsNumber()
  @IsOptional()
  pause_date?: number;

  @IsNumber()
  @IsOptional()
  resume_date?: number;

  @IsBoolean()
  @IsOptional()
  has_scheduled_advance_invoices: boolean;
}

class LinkedPaymentsDTO {
  @IsString()
  txn_id: string;

  @IsOptional()
  @IsString()
  txn_status?: string;

  @IsOptional()
  @IsNumber()
  txn_date?: number;

  @IsOptional()
  @IsNumber()
  txn_amount?: number;

  @IsOptional()
  @IsNumber()
  applied_amount?: number;

  @IsOptional()
  @IsNumber()
  applied_at?: number;
}

export class InvoiceDTO {
  @IsString()
  id: string;

  @IsString()
  customer_id: string;

  @IsString()
  @IsOptional()
  subscription_id?: string;

  @IsString()
  status: string;

  @IsNumber()
  date: number;

  @IsNumber()
  sub_total: number;

  @IsNumber()
  tax: number;

  @IsString()
  currency_code: string;

  @IsNumber()
  @IsOptional()
  paid_date?: number;

  @ValidateNested()
  @Type(() => LinkedPaymentsDTO)
  linked_payments: LinkedPaymentsDTO[];
}

class WebhookDTO {
  @IsString()
  id: string;

  @IsString()
  webhook_status: string;

  @IsString()
  object: string = 'webhook';
}

export class ContentDTO {
  @ValidateNested()
  @Type(() => SubscriptionDTO)
  @IsOptional()
  subscription?: SubscriptionDTO;

  @ValidateNested()
  @Type(() => CustomerDTO)
  @IsOptional()
  customer?: CustomerDTO;

  @ValidateNested()
  @Type(() => InvoiceDTO)
  @IsOptional()
  invoice?: InvoiceDTO;
}

export class ChargebeeWebhookDTO {
  @IsString()
  id: string;

  @IsNumber()
  occurred_at: number;

  @IsString()
  source: string;

  @IsString()
  @IsOptional()
  user: string;

  @IsString()
  object: string = 'event';

  @IsString()
  api_version: string;

  @ValidateNested()
  @Type(() => ContentDTO)
  content: ContentDTO;

  @IsString()
  event_type: string;

  @IsString()
  webhook_status: string;

  @ValidateNested({ each: true })
  @Type(() => WebhookDTO)
  webhooks: WebhookDTO[];
}
