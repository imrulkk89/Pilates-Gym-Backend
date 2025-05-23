import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ReactivateSubsDto } from './reactivate-cancel-subs.dto';
import { Trim } from 'src/common/transformers';

export class ReactivateWithCouponDto extends ReactivateSubsDto {
  @IsOptional()
  @IsString()
  @Trim()
  coupon: string;

  @IsNotEmpty()
  item_id: string;

  @IsNotEmpty()
  price_id: string;

  @IsNotEmpty()
  studio_id: string;
}
