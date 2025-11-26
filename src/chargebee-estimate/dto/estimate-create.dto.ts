import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsDate,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { AddressDto } from './address.dto';
import { SubscriptionItemDto } from './subscription-item.dto';

export class EstimateCreateDto {
  @IsArray()
  @Type(() => SubscriptionItemDto)
  @ValidateNested({ each: true })
  subscriptionItems: SubscriptionItemDto[];

  @IsNotEmpty()
  @Type(() => AddressDto)
  @ValidateNested()
  shippingAddress: AddressDto;

  @IsOptional()
  @Type(() => AddressDto)
  @ValidateNested()
  billingAddress?: AddressDto;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  couponIds?: string[];

  @IsOptional()
  @IsString()
  currencyCode?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startDate?: Date;

  @IsOptional()
  @IsInt()
  @Min(0)
  trialEnd?: number;
}
