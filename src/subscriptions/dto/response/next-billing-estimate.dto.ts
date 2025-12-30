import { ScheduleChangesDto } from './subscription-response.dto';

export interface NextBillingEstimateDto {
  renewal_date: Date | null;
  next_plan_name: string | null;
  line_item_cost: number;
  discount_type: string | null;
  after_discount: number;
  discount_amount: number;
  discount_percent: number;
  coupon_discount: number;
  tax_rate: number;
  sales_tax: number;
  sub_total: number;
  total: number;
  is_roaming_enable: boolean;
  is_roaming_next: boolean;
  roaming_price: number;
  downgrade_plan?: ScheduleChangesDto;
  downgrade_plan_bill?: number;
  downgrade_plan_period?: string;
  coupon_end_date?: Date;
}
