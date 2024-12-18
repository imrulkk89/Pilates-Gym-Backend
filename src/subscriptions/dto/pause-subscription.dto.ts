import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PauseType } from '../types/pauseType';
import { format } from 'date-fns';

export class PauseSubscriptionDto {
  @IsNotEmpty()
  @IsString()
  resume_date: string;

  @IsOptional()
  @IsString()
  pause_date?: string = format(new Date(), 'yyyy-MM-dd').toString();

  @IsNotEmpty()
  @IsString()
  pause_type: PauseType = PauseType.INSTANT;

  @IsOptional()
  @IsBoolean()
  is_admin_action?: boolean = false;

  @IsOptional()
  @IsBoolean()
  is_cancel_action?: boolean = false;
}
