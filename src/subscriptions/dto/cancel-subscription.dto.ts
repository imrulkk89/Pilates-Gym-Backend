import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CancelSubscriptionDto {
  @IsNotEmpty()
  @IsString()
  category_id: string;

  @IsNotEmpty()
  @IsString()
  option_id: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
