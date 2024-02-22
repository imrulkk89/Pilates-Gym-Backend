import { Prisma } from '@prisma/client';
import {
  IsArray,
  IsDate,
  IsJSON,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateSubscriptionDto
  implements Prisma.SubscriptionUncheckedCreateInput
{
  @IsNotEmpty()
  @IsString()
  chargebee_id: string;

  @IsNotEmpty()
  @IsNumber()
  survey_id: number;

  @IsNotEmpty()
  @IsNumber()
  studio_id: number;

  @IsNotEmpty()
  @IsString()
  user_email: string;

  @IsNotEmpty()
  @IsString()
  item: string;

  @IsNotEmpty()
  @IsString()
  @IsArray()
  price_ids: string[];

  @IsOptional()
  @IsNumber()
  monthly_bill: number;

  @IsOptional()
  @IsDate()
  start_date: Date;

  @IsOptional()
  @IsDate()
  end_date: Date;

  @IsOptional()
  @IsDate()
  activated_date: Date;

  @IsOptional()
  @IsDate()
  pause_date: Date;

  @IsOptional()
  @IsDate()
  resume_date: Date;

  @IsOptional()
  @IsDate()
  next_billing_date: Date;

  @IsOptional()
  @IsJSON()
  meta_data: Prisma.JsonValue;

  @IsOptional()
  @IsString()
  status: string;
}
