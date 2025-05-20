import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { isEmailDomainValid } from 'src/common/validators/email-domain-validator';
import { Transform } from 'class-transformer';

export class BillingAddressDto {
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  first_name?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  last_name?: string;

  @IsOptional()
  @IsString()
  line1?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  zip?: string;

  @IsOptional()
  @IsString()
  country?: string;
}

export class CreateUserDto implements Partial<Prisma.UserUncheckedCreateInput> {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  inviter_id?: string;

  @IsNotEmpty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  first_name: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  last_name?: string;

  @IsNotEmpty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @isEmailDomainValid()
  email: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  phone?: string;

  @IsNotEmpty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(8)
  @MaxLength(32)
  @Matches(/((?=.*\d)|(?=.*\W+))(?![.\n])(?=.*[A-Z])(?=.*[a-z]).*$/, {
    message: 'Password is too weak.',
  })
  password: string;

  @IsOptional()
  @IsString()
  refresh_token?: string;

  @IsOptional()
  @IsString()
  reset_token?: string;

  @IsOptional()
  @IsString()
  status?: string = 'active';

  @IsNotEmpty()
  @IsString()
  card_no: string;

  @IsNotEmpty()
  @IsNumber()
  card_exp_month: number;

  @IsNotEmpty()
  @IsNumber()
  card_exp_year: number;

  @IsNotEmpty()
  @IsString()
  card_cvv: string;

  @IsNotEmpty()
  @IsString()
  survey_id: string;

  @IsNotEmpty()
  @IsString()
  studio_id: string;

  @IsNotEmpty()
  @IsString()
  item: string;

  @IsNotEmpty()
  @IsArray()
  price_ids: string[];

  @IsNotEmpty()
  @IsString()
  birth_date?: string | Date;

  @IsOptional()
  @IsString()
  address_line_1?: string;

  @IsOptional()
  @IsString()
  address_line_2?: string;

  @IsOptional()
  @IsString()
  town_suburb?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  postcode?: string;

  @IsOptional()
  @IsString()
  emergency_name?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  emergency_phone?: string;

  @IsOptional()
  @IsBoolean()
  marketing_email?: boolean = false;

  @IsOptional()
  @IsBoolean()
  marketing_sms?: boolean = false;

  @IsOptional()
  @IsString()
  chargebee_id?: string;

  @IsOptional()
  @IsString()
  country_id?: string;

  @IsOptional()
  @IsString()
  billing_period?: string;

  @IsOptional()
  @Type(() => BillingAddressDto)
  billing_address?: Prisma.JsonValue | null;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  coupon?: string;

  @IsOptional()
  @IsString()
  segment_id?: string;

  @IsOptional()
  @IsString()
  landing_url?: string;

  @IsOptional()
  @IsObject()
  utm_params?: object;

  @IsOptional()
  @IsArray()
  tokens?: Prisma.JsonValue | null;
}
