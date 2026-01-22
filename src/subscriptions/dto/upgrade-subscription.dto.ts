import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Trim } from 'src/common/transformers';
import { PlanCadenceType, PlanUpdateType } from '../types/subscription';
import { CreateSubscriptionDto } from './create-subscription.dto';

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

  @IsOptional()
  @IsString()
  @Trim()
  coupon?: string;
}
