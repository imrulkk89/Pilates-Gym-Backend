import {
    IsNotEmpty,
    IsOptional,
    IsString
} from 'class-validator';
import { AddressDto } from './address.dto';


export class EstimateSingleItemDto {
  @IsString()
  customerId: string;

  @IsNotEmpty()
  items: Array<{ id: string; qty?: number; unitPrice?: number }>;

  @IsOptional()
  shippingAddress?: AddressDto;

  @IsOptional()
  currencyCode?: string;
}
