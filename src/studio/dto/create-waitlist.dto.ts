import { Prisma } from '@prisma/client';
import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateWaitlistDto
  implements Prisma.StudioWaitlistUncheckedCreateInput
{
  @IsNotEmpty()
  @IsNumber()
  studio_id: number;

  @IsOptional()
  @IsString()
  user_email: string;
}
