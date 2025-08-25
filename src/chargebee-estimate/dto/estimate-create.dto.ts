import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { AddressDto } from './address.dto';
import { SubscriptionItemDto } from './subscription-item.dto';

export class EstimateCreateDto {
  @IsArray()
  @Type(() => SubscriptionItemDto)
  @ValidateNested({ each: true })
  subscriptionItems: SubscriptionItemDto[];

  @IsOptional()
  @Type(() => AddressDto)
  billingAddress?: AddressDto;

  @IsOptional() @IsArray()
  @Type(() => String)
  couponIds?: string[];

  @IsOptional() @IsString()
  currencyCode?: string;

  @IsOptional()
  @Type(() => Date)
  startDate?: Date;

  @IsOptional() @IsInt() @Min(0)
  trialEnd?: number;
}