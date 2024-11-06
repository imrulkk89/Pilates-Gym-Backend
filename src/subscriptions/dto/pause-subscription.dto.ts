import { IsNotEmpty, IsString } from 'class-validator';
import { PauseType } from '../types/pauseType';

export class PauseSubscriptionDto {
  @IsNotEmpty()
  @IsString()
  resume_date: string;

  @IsNotEmpty()
  @IsString()
  pause_date?: string;

  @IsNotEmpty()
  @IsString()
  pause_type: PauseType = PauseType.INSTANT;
}
