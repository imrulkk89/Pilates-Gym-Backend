import { IsNotEmpty, IsString } from 'class-validator';

export class CancelScheduledChangeDto {
  @IsNotEmpty()
  @IsString()
  subscription_id: string;

  @IsNotEmpty()
  @IsString()
  chargebee_id: string;
}
