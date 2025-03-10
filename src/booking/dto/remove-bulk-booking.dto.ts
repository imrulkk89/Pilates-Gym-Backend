import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class RemoveBulkBookingDto {
  @IsNotEmpty()
  @Transform(({ value }) => new Date(value))
  @IsDate()
  start_date: Date;

  @IsOptional()
  @Transform(({ value }) => value && new Date(value))
  @IsDate()
  end_date?: Date;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsBoolean()
  is_admin_action?: boolean;
}
