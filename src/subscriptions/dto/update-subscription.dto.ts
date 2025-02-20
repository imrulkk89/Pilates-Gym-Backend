import { PartialType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { IsNotEmpty, IsString } from 'class-validator';
import { PlanChangeType, PlanUpdateType } from '../types/subscription';

export class UpdateSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsNotEmpty()
  @IsString()
  change_type: PlanChangeType;

  @IsNotEmpty()
  @IsString()
  upgrade_type: PlanUpdateType = PlanUpdateType.SCHEDULED;
}
