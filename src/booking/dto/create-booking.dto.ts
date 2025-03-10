import { Prisma, CreditType } from '@prisma/client';
import {
  IsBoolean,
  IsDate,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsEnum,
} from 'class-validator';

export class CreateBookingDto implements Prisma.BookingUncheckedCreateInput {
  @IsNotEmpty()
  @IsString()
  class_id: string;

  @IsNotEmpty()
  @IsString()
  studio_id: string;

  @IsNotEmpty()
  @IsString()
  user_id: string;

  @IsNotEmpty()
  @IsString()
  credit_history_id: string;

  @IsNotEmpty()
  @IsDate()
  date: Date;

  @IsOptional()
  @IsBoolean()
  is_waitlist?: boolean;

  @IsOptional()
  @IsNumber()
  waitlist_position?: number;

  @IsOptional()
  @IsBoolean()
  instance?: boolean;

  @IsNotEmpty()
  @IsEnum(CreditType)
  credit_type: CreditType;

  @IsOptional()
  @IsBoolean()
  is_admin_action?: boolean = false;
}
