import { IsEnum, IsNotEmpty, IsString, Matches } from 'class-validator';
import { WeekDay } from '@prisma/client';

export class UpcomingSlotsQueryDto {
  @IsNotEmpty()
  @IsString()
  studio_id: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: 'start_time must be in HH:mm format' })
  start_time: string;

  @IsNotEmpty()
  @IsString()
  class_type_id: string;

  @IsNotEmpty()
  @IsEnum(WeekDay)
  week_day: WeekDay;
}
