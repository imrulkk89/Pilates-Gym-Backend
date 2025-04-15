import { PartialType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { IsBoolean, IsDate, IsOptional, IsString } from 'class-validator';

export class UpdateSubscriptionDto extends PartialType(CreateSubscriptionDto) {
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
