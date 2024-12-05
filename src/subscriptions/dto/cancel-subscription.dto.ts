import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CancelSubscriptionDto {
  @IsNotEmpty()
  @IsString()
  cancellation_reason: string;

  @IsNotEmpty()
  @IsString()
  cancellation_sub_reason: string;

  @IsOptional()
  @IsString()
  cancellation_free_text: string;
}
