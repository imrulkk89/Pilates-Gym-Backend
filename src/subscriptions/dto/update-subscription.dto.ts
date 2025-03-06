import { PartialType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { IsDate, IsOptional } from 'class-validator';

export class UpdateSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsOptional()
  @IsDate()
  credit_start_date?: Date;

  @IsOptional()
  @IsDate()
  credit_end_date?: Date;
}
