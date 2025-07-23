import { Prisma } from '@pronto-pilates/pronto-database';
import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateChargebeeInfoDto
  implements Prisma.ChargebeeInfoUncheckedCreateInput
{
  @IsNotEmpty()
  @IsString()
  item_id: string;

  @IsNotEmpty()
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description: string | null;

  @IsNotEmpty()
  @IsString()
  family_id: string;

  @IsNotEmpty()
  @IsString()
  type: string;

  @IsNotEmpty()
  @IsString()
  status: string;

  @IsNotEmpty()
  @IsString()
  price_id: string;

  @IsNotEmpty()
  @IsNumber()
  price: number;

  @IsNotEmpty()
  @IsString()
  pricing_model: string;

  @IsNotEmpty()
  @IsString()
  currency: string;

  @IsOptional()
  @IsNumber()
  period: number | null;

  @IsOptional()
  @IsString()
  period_unit: string | null;
}
