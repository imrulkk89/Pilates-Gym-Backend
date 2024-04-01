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
  @IsString()
  survey_id: string;

  @IsNotEmpty()
  @IsString()
  studio_id: string;

  @IsNotEmpty()
  @IsString()
  user_id: string;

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

  @IsNotEmpty()
  @IsString()
  billing_period: string;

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
