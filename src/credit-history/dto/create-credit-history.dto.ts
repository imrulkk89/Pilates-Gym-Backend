import { Prisma } from '@prisma/client';
import { IsNotEmpty, IsNumber, IsString, IsOptional } from 'class-validator';

export class CreateCreditHistoryDto
  implements Prisma.CreditHistoryUncheckedCreateInput
{
  @IsNotEmpty()
  @IsString()
  user_id: string;

  @IsOptional()
  @IsString()
  reason: string;
}
