import { IsBoolean, IsOptional } from 'class-validator';

export class UnpauseDto {
  @IsOptional()
  @IsBoolean()
  end_pause_for_cancel?: boolean = false;
}
