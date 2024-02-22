import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateStudioDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsNotEmpty()
  @IsNumber()
  country_id: number;

  @IsNotEmpty()
  @IsNumber()
  state_id: number;

  @IsOptional()
  @IsNumber()
  town_id: number;

  @IsOptional()
  @IsNumber()
  machine: number;

  @IsOptional()
  @IsNumber()
  seat: number;

  @IsOptional()
  @IsNumber()
  occupied: number;

  @IsOptional()
  @IsNumber()
  lat: number;

  @IsOptional()
  @IsNumber()
  long: number;

  @IsOptional()
  @IsBoolean()
  isLaunched: boolean = false;

  @IsOptional()
  @IsBoolean()
  isWaitlisted: boolean = false;
}
