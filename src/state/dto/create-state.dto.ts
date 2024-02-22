import {
  IsJSON,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateStateDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  postal: string;

  @IsOptional()
  @IsJSON()
  coordinates: JSON;

  @IsNotEmpty()
  @IsNumber()
  country_id: number;
}
