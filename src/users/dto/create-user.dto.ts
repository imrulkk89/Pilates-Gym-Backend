import { Prisma } from '@prisma/client';
import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateUserDto implements Partial<Prisma.UserUncheckedCreateInput> {
  @IsNotEmpty()
  @IsString()
  first_name: string;

  @IsOptional()
  @IsString()
  last_name?: string;

  @IsNotEmpty()
  @IsString()
  email: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(32)
  @Matches(/((?=.*\d)|(?=.*\W+))(?![.\n])(?=.*[A-Z])(?=.*[a-z]).*$/, {
    message: 'password too weak',
  })
  password: string;

  @IsOptional()
  @IsString()
  refresh_token?: string;

  @IsOptional()
  @IsString()
  status?: string = 'active';

  @IsNotEmpty()
  @IsString()
  card_no: string;

  @IsNotEmpty()
  @IsNumber()
  card_exp_month: number;

  @IsNotEmpty()
  @IsNumber()
  card_exp_year: number;

  @IsNotEmpty()
  @IsString()
  card_cvv: string;

  @IsNotEmpty()
  @IsNumber()
  survey_id: number;

  @IsNotEmpty()
  @IsNumber()
  studio_id: number;

  @IsNotEmpty()
  @IsString()
  item: string;

  @IsNotEmpty()
  @IsArray()
  price_ids: string[];
}
