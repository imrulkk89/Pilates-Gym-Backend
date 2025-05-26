import { IsOptional, IsString } from 'class-validator';
import { UpdateSubscriptionDto } from './update-subscription.dto';
import { Trim } from 'src/common/transformers';

export class ReactivateWithCouponDto extends UpdateSubscriptionDto {
  @IsOptional()
  @IsString()
  @Trim()
  coupon: string;
}
