import { PartialType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { IsNotEmpty, IsString } from 'class-validator';
import { PlanCadenceType, PlanUpdateType } from '../types/subscription';

export class UpgradeSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsNotEmpty()
  @IsString()
  cadence_type: PlanCadenceType;

  @IsNotEmpty()
  @IsString()
  upgrade_type: PlanUpdateType = PlanUpdateType.SCHEDULED;
}
