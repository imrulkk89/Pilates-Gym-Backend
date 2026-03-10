import { CreditType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateBookingDto {
  @IsNotEmpty()
  @IsString()
  class_id: string;

  @IsNotEmpty()
  @IsString()
  studio_id: string;

  @IsNotEmpty()
  @Type(() => Date)
  @IsDate()
  date: Date;

  @IsOptional()
  @IsString()
  date_string?: string;

  @IsOptional()
  @IsString()
  studio_timezone?: string;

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
  @IsString()
  inviter_booking_id?: string;

  @IsOptional()
  @IsBoolean()
  is_rescheduled?: boolean;
}

export class AdminCreateBookingDto extends CreateBookingDto {
  @IsNotEmpty()
  @IsString()
  user_id: string;
}
