import { Exclude, Expose, Transform, Type } from 'class-transformer';
import { normalizeDateOnlyToNoon } from 'src/helpers/date-converters';
import {
  BillingAddressDto,
  CountryDto,
} from 'src/subscriptions/dto/response/subscription-response.dto';

// Define the DTO for the nested subscription
class SubscriptionDto {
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
  @Expose() credit_start_date: Date;
  @Expose() credit_end_date: Date;
  @Expose() activated_date: Date | null;
  @Expose() pause_date: Date | null;
  @Expose() resume_date: Date | null;
  @Expose() next_billing_date: Date;
  @Expose() meta_data: string | null;
  @Expose() status: string;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;
  @Expose() billing_period: string;
  @Expose() coupon: string;
}

// Define the main response DTO
export class UserResponseDto {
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
  @Expose() emergency_name: string | null;
  @Expose() emergency_phone: string | null;
  @Expose() marketing_email: boolean;
  @Expose() marketing_sms: boolean;
  @Expose() status: string;
  @Expose() regular_credits: number;
  @Expose() non_expiring_credits: number;
  @Expose() has_late_cancellation: boolean;
  @Expose() is_pronto_60_member: boolean;
  @Expose() created_at: Date;
  @Expose() updated_at: Date;

  @Type(() => BillingAddressDto)
  @Expose()
  billing_address: BillingAddressDto;

  @Expose() country_id: string;
  @Expose() deleted_at: Date | null;

  @Type(() => SubscriptionDto)
  @Expose()
  subscription: SubscriptionDto;

  @Type(() => CountryDto)
  @Expose()
  country: CountryDto;

  @Exclude()
  password: string;

  @Exclude()
  refresh_token: string;
}
