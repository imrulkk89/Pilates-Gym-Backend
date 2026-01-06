import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class SubscriptionItemDto {
  @IsString()
  item_price_id: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  unit_price?: number;
}
