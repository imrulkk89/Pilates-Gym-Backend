import { DoorAccessProviderType, PauseType, PriceType } from '@prisma/client';
import { JsonObject, JsonValue } from '@prisma/client/runtime/library';
import { Exclude, Expose, Transform, Type } from 'class-transformer';
import { normalizeDateOnlyToNoon } from 'src/helpers/date-converters';
import { RegionalUrls } from 'src/country/types';

class BookingSettingsDto {
  @Expose() id: string;
  @Expose() studio_id: string;
  @Expose() class_size: number;
  @Expose() time_table_weeks: number;
  @Expose() cancel_limit: number;
  @Expose() is_late_cancellation_charged: boolean;
  @Expose() is_no_show_charged: boolean;
  @Expose() is_wait_list_enabled: boolean;
  @Expose() wait_list_spaces: number;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() fill_strategy: string;
}

class CapacitySettingsDto {
  @Expose() id: string;
  @Expose() studio_id: string;
  @Expose() is_peak_registration_enabled: boolean;
  @Expose() is_off_peak_registration_enabled: boolean;
  @Expose() peak_member_limit: number;
  @Expose() off_peak_member_limit: number;
  @Expose() launch_date: Date;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() wait_list_strategy: string;
}

class StateDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() postal: string | null;
  @Expose() coordinates: JsonObject | null;
  @Expose() country_id: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
}

class StudioDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() email: string;
  @Expose() phone_number: string;
  @Expose() kisi_group_id: string;
  @Expose() cms_page_slug: string;
  @Expose() cms_waitlist_url: string | null;
  @Expose() facebook: string | null;
  @Expose() instagram: string | null;
  @Expose() website_url: string;
  @Expose() city: string;
  @Expose() address_1: string | null;
  @Expose() address_2: string | null;
  @Expose() seat: number;
  @Expose() occupied: number;
  @Expose() machine: number;
  @Expose() lat: string | null;
  @Expose() long: string | null;
  @Expose() state_id: string;
  @Expose() country_id: string;
  @Expose() plan_set_id: string;
  @Expose() postal_code: string | null;
  @Expose() timezone: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;

  @Type(() => BookingSettingsDto)
  @Expose()
  booking_settings: BookingSettingsDto;

  @Type(() => CapacitySettingsDto)
  @Expose()
  capacity_settings: CapacitySettingsDto;

  @Type(() => StateDto)
  @Expose()
  state: StateDto;
}

export class BillingAddressDto {
  @Expose() full_name?: string;
  @Expose() country?: string;
  @Expose() state?: string;
  @Expose() city?: string;
  @Expose() zip?: string;
  @Expose() line1?: string;
  @Expose() line2?: string;
}

class DoorAccessProviderDto {
  @Expose() id: string;
  @Expose() name: DoorAccessProviderType;
  @Expose() config: JsonValue | null;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
}

export class CountryDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() country_code: string;
  @Expose() currency: string;
  @Expose() date_format: string;
  @Expose() language: string;
  @Expose() require_billing_address: boolean;
  @Expose() show_sales_tax: boolean;
  @Expose() enable_all_access: boolean;
  @Expose() time_format: string;
  @Expose() regional_urls: RegionalUrls | null;

  @Type(() => DoorAccessProviderDto)
  @Expose()
  door_access_provider?: DoorAccessProviderDto;
}

class UserDto {
  @Expose() id: string;
  @Expose() first_name: string;
  @Expose() last_name: string;
  @Expose() email: string;
  @Expose() chargebee_id: string;
  @Expose() kisi_id: number;
  @Expose() phone: string;
  @Expose() reset_token: string | null;
  // Normalize the birth_date with timezone adjustment to noon (12:00:00) UTC
  @Transform(({ value }) => normalizeDateOnlyToNoon(value))
  @Expose()
  birth_date: Date;
  @Expose() card_type: string;
  @Expose() masked_card_number: string;
  @Expose() card_exp_month: number;
  @Expose() card_exp_year: number;
  @Expose() address_line_1: string | null;
  @Expose() address_line_2: string | null;
  @Expose() town_suburb: string | null;
  @Expose() state: string | null;
  @Expose() postcode: string | null;
  @Expose() country_id: string;
  @Expose() emergency_name: string | null;
  @Expose() emergency_phone: string | null;
  @Expose() marketing_email: boolean;
  @Expose() marketing_sms: boolean;
  @Expose() status: string;
  @Expose() invite_code: string;
  @Expose() regular_credits: number;
  @Expose() non_expiring_credits: number;
  @Expose() has_late_cancellation: boolean;
  @Expose() is_pronto_60_member: boolean;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;

  @Type(() => BillingAddressDto)
  @Expose()
  billing_address: BillingAddressDto;

  @Type(() => CountryDto)
  @Expose()
  country: CountryDto;

  @Expose() deleted_at: Date | null;
}

class ItemDetailsDto {
  @Expose() id: string;
  @Expose() item: string;
  @Expose() price_id: string;
  @Expose() price: number;
  @Expose() pricing_model: string;
  @Expose() country_id: string;
  @Expose() entitlements: string[];
  @Expose() state_id: string | null;
  @Expose() town_id: string | null;
  @Expose() tax: number;
  @Expose() currency: string;
  @Expose() period: number;
  @Expose() period_unit: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
}

class MetaDataDto {
  @Expose() order: number;
  @Expose() message: string;
  @Expose() popularity: string;
  @Expose() class_price: number;
  @Expose() total_class: number;
  @Expose() lock_in_header: string;
  @Expose() lock_in_message: string;
  @Expose() roaming_message: string;
  @Expose() roaming_included: boolean;
  @Expose() popularity_message: string;
}

class ChargebeeDto {
  @Expose() id: string;
  @Expose() order: number;
  @Expose() item_id: string;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() family_id: string;
  @Expose() type: string;
  @Expose() total_class: number;
  @Expose() class_price: number;
  @Expose() status: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;

  @Type(() => MetaDataDto)
  @Expose()
  meta_data: MetaDataDto;

  @Type(() => ItemDetailsDto)
  @Expose()
  item_details: ItemDetailsDto[];
}

class ChargebeeItemDto {
  @Expose() id: string;
  @Expose() order: number;
  @Expose() item_id: string;
  @Expose() name: string;
  @Expose() description: string;
  @Expose() family_id: string;
  @Expose() type: string;
  @Expose() total_class: number;
  @Expose() class_price: number;
  @Expose() status: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() meta_data: JSON;
}

class ChargebeePriceDto {
  @Expose() id: string;
  @Expose() item: string;
  @Expose() price_id: string;
  @Expose() price: number;
  @Expose() price_version: number;
  @Expose() is_default: boolean;
  @Expose() pricing_model: string;
  @Expose() country_id: string;
  @Expose() entitlements: string[];
  @Expose() state_id: string;
  @Expose() town_id: string;
  @Expose() tax: number;
  @Expose() currency: string;
  @Expose() period: number;
  @Expose() period_unit: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;

  @Type(() => ChargebeeItemDto)
  @Expose()
  chargebee: ChargebeeItemDto;
}

export class ScheduleChangesDto {
  @Expose() id: string;
  @Expose() old_item: string;
  @Expose() new_item: string;
  @Expose() old_price_id: string;
  @Expose() new_price_id: string;
  @Expose() effective_date: Date;
  @Expose() subscription_id: string;

  @Type(() => ChargebeeItemDto)
  @Expose()
  chargebee_item: ChargebeeItemDto;

  @Type(() => ChargebeePriceDto)
  @Expose()
  chargebee_price: ChargebeePriceDto;
}

class CouponDetailsDto {
  @Expose() id: string;
  @Expose() chargebee_id: string;
  @Expose() discount_type: string;
  @Expose() discount_value: number;
  @Expose() duration_type: string;
  @Expose() valid_till: Date;
  @Expose() redemptions: number;
  @Expose() apply_on: string;
  @Expose() applicable_items: string[];
  @Expose() status: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() invoice_name: string;
  @Expose() period: number;
  @Expose() period_unit: string;
}

export class BillDetailsDto {
  @Expose() amount: number;
  @Expose() period: string;
  @Expose() isRoaming: boolean;
  @Expose() isNextRoaming: boolean;
  @Expose() roamingPrice: number;
  @Expose() nextBill: number;
  @Expose() downgradePlan?: ScheduleChangesDto;
  @Expose() downgradePlanBill?: number;
  @Expose() downgradePlanPeriod?: string;
  @Expose() discountPrice?: string;
  @Expose() couponEndDate?: Date;
  @Expose() salesTax?: string;
  @Expose() totalDiscount?: string;
}

export class SubscriptionItemDto {
  @Expose() id: string;
  @Expose() price_id: string;
  @Expose() subscription_id: string;
  @Expose() type: PriceType;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() removed_at: Date;
  @Expose() price: ChargebeePriceDto;
}

export class SubscriptionResponseDto {
  @Expose() id: string;
  @Expose() chargebee_id: string;
  @Expose() survey_id: string;
  @Expose() studio_id: string;
  @Expose() user_id: string;
  @Expose() item: string;
  @Expose() switch_item: string | null;
  @Expose() switch_date: Date | null;
  @Expose() price_ids: string[];
  @Expose() all_access: string;
  @Expose() start_date: Date;
  @Expose() end_date: Date;
  @Expose() activated_date: Date | null;
  @Expose() pause_date: Date | null;
  @Expose() resume_date: Date | null;
  @Expose() next_billing_date: Date;
  @Expose() credit_start_date: Date | null;
  @Expose() credit_end_date: Date | null;
  @Expose() meta_data: string | null;
  @Expose() status: string;
  @Expose() initial_status: string | null;
  @Expose() trial_at_signup: boolean;
  @Expose() future_at_signup: boolean;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() billing_period: string;
  @Expose() tax_rate: number | null; // float representing percentage (e.g. 8.75 for 8.75%)
  @Expose() sub_total: number | null; // integer in cents
  @Expose() total: number | null; // integer in cents
  @Expose() coupon: string;
  @Expose() coupon_applied_at: Date | null;
  @Expose() coupon_expire_at: Date | null;

  @Type(() => SubscriptionItemDto)
  @Expose()
  subscription_items: SubscriptionItemDto[];

  @Type(() => ScheduleChangesDto)
  @Expose()
  scheduled_changes: ScheduleChangesDto[];

  @Type(() => StudioDto)
  @Expose()
  studio: StudioDto;

  @Type(() => UserDto)
  @Expose()
  user: UserDto;

  @Type(() => ChargebeeDto)
  @Expose()
  chargebee: ChargebeeDto;

  @Type(() => CouponDetailsDto)
  @Expose()
  coupon_details: CouponDetailsDto;

  @Type(() => BillDetailsDto)
  @Expose()
  bill_details?: BillDetailsDto;

  // Exclude sensitive fields
  @Exclude()
  password: string;

  // Exclude sensitive fields
  @Exclude()
  refresh_token: string;

  @Expose() pause_type: PauseType;
}
