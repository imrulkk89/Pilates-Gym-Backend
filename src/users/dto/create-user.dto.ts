import { InviteFlowType, Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  registerDecorator,
  ValidateIf,
  ValidationOptions,
} from 'class-validator';
import { differenceInYears } from 'date-fns';
import { normalizeDateOnlyToNoon } from 'src/helpers/date-converters';
import { Trim } from 'src/common/transformers';
import { isEmailDomainValid } from 'src/common/validators/email-domain-validator';

export function MinAge(minAge: number, validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'minAge',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: string | Date): boolean {
          if (!value) return true;
          const birthDate = new Date(value);
          if (isNaN(birthDate.getTime())) return false;
          // Normalize birth_date to noon before age calculation to prevent timezone issues
          const normalizedBirthDate = normalizeDateOnlyToNoon(birthDate);
          return differenceInYears(new Date(), normalizedBirthDate) >= minAge;
        },
      },
    });
  };
}

export class BillingAddressDto {
  @IsOptional()
  @IsString()
  @Trim()
  full_name?: string;

  @IsOptional()
  @IsString()
  @Trim()
  first_name?: string;

  @IsOptional()
  @IsString()
  @Trim()
  last_name?: string;

  @IsOptional()
  @IsString()
  @Trim()
  line1?: string;

  @IsOptional()
  @IsString()
  @Trim()
  line2?: string;

  @IsOptional()
  @IsString()
  @Trim()
  city?: string;

  @IsOptional()
  @IsString()
  @Trim()
  state?: string;

  @IsOptional()
  @IsString()
  @Trim()
  zip?: string;

  @IsOptional()
  @IsString()
  @Trim()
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
  @Trim()
  first_name: string;

  @IsOptional()
  @IsString()
  @Trim()
  last_name?: string;

  @IsNotEmpty()
  @IsString()
  @Trim()
  @isEmailDomainValid()
  email: string;

  @IsOptional()
  @IsString()
  @Trim()
  phone?: string;

  @IsNotEmpty()
  @IsString()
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
  @MinAge(16, { message: 'You must be at least 16 years old.' })
  birth_date: string | Date;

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
  @Trim()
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
  @Trim()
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
  @IsString()
  client_user_agent?: string;

  @IsOptional()
  @IsArray()
  tokens?: Prisma.JsonValue | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsEnum(InviteFlowType, {
    message: 'invite_flow_type must be either "pronto" or "class" or "null"',
  })
  invite_flow_type?: InviteFlowType | null;

  @IsNotEmpty()
  @IsBoolean()
  accept_terms_privacy: boolean = false;
}
