import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsDate, IsOptional, IsString } from 'class-validator';
import { CreateSubscriptionDto } from './create-subscription.dto';

export class UpdateSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsOptional()
  @IsDate()
  credit_start_date?: Date;

  @IsOptional()
  @IsDate()
  credit_end_date?: Date;

  @IsOptional()
  @IsBoolean()
  is_admin_action?: boolean = false;

  @IsOptional()
  @IsDate()
  credit_start_date?: Date;

  @IsOptional()
  @IsDate()
  credit_end_date?: Date;

  @IsOptional()
  @IsString()
  all_access?: string;
}
