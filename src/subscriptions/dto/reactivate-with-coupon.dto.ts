import { IsNotEmpty } from 'class-validator';
import { ReactivateSubsDto } from './reactivate-cancel-subs.dto';

export class ReactivateWithCouponDto extends ReactivateSubsDto {
  @IsNotEmpty()
  coupon: string;

  @IsNotEmpty()
  item_id: string;

  @IsNotEmpty()
  price_id: string;

  @IsNotEmpty()
  studio_id: string;
}
