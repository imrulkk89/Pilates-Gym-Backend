import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EstimateItemDto } from './estimate-single-item.dto';
import { AddressDto } from './address.dto';

export class EstimateIncludeAddonDto {
  @IsNotEmpty()
  @ValidateNested()
  @Type(() => EstimateItemDto)
  item: EstimateItemDto;

  @IsOptional()
  @IsString()
  currencyCode?: string;

  @IsOptional()
  @IsArray()
  couponIds?: Array<string>;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  shippingAddress?: AddressDto;
}
