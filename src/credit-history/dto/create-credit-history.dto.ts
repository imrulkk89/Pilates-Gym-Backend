import { CreditType, Prisma } from '@pronto-pilates/pronto-database';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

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
