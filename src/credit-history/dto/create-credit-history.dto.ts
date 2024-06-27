import { Prisma, CreditType } from '@prisma/client';
import { IsNotEmpty, IsString, IsOptional, IsEnum } from 'class-validator';

export class CreateCreditHistoryDto
  implements Prisma.CreditHistoryUncheckedCreateInput
{
  @IsNotEmpty()
  @IsString()
  user_id: string;

  @IsOptional()
  @IsString()
  reason: string;

  @IsNotEmpty()
  @IsEnum(CreditType)
  credit_type: CreditType;
}
