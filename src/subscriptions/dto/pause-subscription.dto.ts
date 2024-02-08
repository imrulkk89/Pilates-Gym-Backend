import { IsNotEmpty, IsString } from 'class-validator';

export class PauseSubscriptionDto {
  @IsNotEmpty()
  @IsString()
  resume_date: string;
}
