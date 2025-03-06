import { IsNotEmpty, IsString } from 'class-validator';

export class CancelScheduledChangeDto {
  @IsNotEmpty()
  @IsString()
  scheduled_change_id: string;

  @IsNotEmpty()
  @IsString()
  chargebee_id: string;
}
