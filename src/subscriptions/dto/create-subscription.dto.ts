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
  @IsArray()
  price_ids: string[];

  @IsOptional()
  @IsString()
  switch_item?: string;

  @IsOptional()
  @IsDate()
  switch_date?: string | Date;

  @IsOptional()
  @IsNumber()
  monthly_bill: number;

  @IsOptional()
  @IsDate()
  start_date: string | Date;

  @IsOptional()
  @IsDate()
  end_date: string | Date;

  @IsOptional()
  @IsDate()
  activated_date: string | Date;

  @IsOptional()
  @IsDate()
  pause_date: string | Date;

  @IsOptional()
  @IsDate()
  resume_date: string | Date;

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
