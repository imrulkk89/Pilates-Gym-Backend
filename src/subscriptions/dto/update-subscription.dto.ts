import { PartialType } from '@nestjs/mapped-types';
import { IsDate, IsOptional, IsNotEmpty, IsString } from 'class-validator';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { PlanCadenceType, PlanUpdateType } from '../types/subscription';

export class UpdateSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsOptional()
  @IsDate()
  credit_start_date?: Date;

  @IsOptional()
  @IsDate()
  credit_end_date?: Date;
  
  @IsNotEmpty()
  @IsString()
  cadence_type: PlanCadenceType;

  @IsNotEmpty()
  @IsString()
  upgrade_type: PlanUpdateType = PlanUpdateType.SCHEDULED;
}
