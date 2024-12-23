import { IsBoolean, IsOptional } from 'class-validator';

export class SimpleEndPauseDto {
  @IsOptional()
  @IsBoolean()
  end_pause_for_cancel?: boolean = false;
}
