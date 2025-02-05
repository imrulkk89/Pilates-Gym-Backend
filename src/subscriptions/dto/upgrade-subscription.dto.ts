import { PartialType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';
import { IsNotEmpty, IsString } from 'class-validator';

export class UpgradeSubscriptionDto extends PartialType(CreateSubscriptionDto) {
  @IsNotEmpty()
  @IsString()
  upgrade_type: string;
}
