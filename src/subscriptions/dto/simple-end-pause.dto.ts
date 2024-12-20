import { IsBoolean, IsOptional } from 'class-validator';

export class SimpleEndPauseDto {
  @IsOptional()
  @IsBoolean()
  simple_end_pause?: boolean = false;
}
