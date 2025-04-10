import { PartialType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PlanCadenceType, PlanUpdateType } from '../types/subscription';

export class UpgradeSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsNotEmpty()
  @IsString()
  cadence_type: PlanCadenceType;

  @IsNotEmpty()
  @IsString()
  upgrade_type: PlanUpdateType;

  @IsOptional()
  @IsBoolean()
  is_admin_action?: boolean = false;
}
