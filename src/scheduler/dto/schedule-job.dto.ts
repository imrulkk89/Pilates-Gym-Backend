import { Prisma, ScheduledJobType } from '@pronto-pilates/pronto-database';
import {
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export class ScheduleJobDto {
  @IsNotEmpty()
  @IsString()
  executeAt: string;

  @IsNotEmpty()
  @IsString()
  jobType: ScheduledJobType;

  @IsNotEmpty()
  @IsBoolean()
  persist: boolean;

  @IsOptional()
  @IsObject()
  data?: Prisma.JsonValue;

  @IsOptional()
  @IsString()
  schedule_id?: string;
}
