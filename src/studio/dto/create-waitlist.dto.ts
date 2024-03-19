import { Prisma } from '@prisma/client';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateWaitlistDto
  implements Prisma.StudioWaitlistUncheckedCreateInput
{
  @IsNotEmpty()
  @IsString()
  studio_id: string;

  @IsOptional()
  @IsString()
  user_id: string;
}
