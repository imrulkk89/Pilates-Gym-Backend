import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AdminCheckInDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  studioId: string;

  @IsString()
  @IsNotEmpty()
  timezone: string;

  @IsOptional()
  @IsString()
  source?: string;
}
