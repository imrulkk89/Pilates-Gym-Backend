import { Prisma } from '@prisma/client';
import { IsNotEmpty, IsString } from 'class-validator';

export class AuthDto implements Partial<Prisma.UserUncheckedCreateInput> {
  @IsNotEmpty()
  @IsString()
  email: string;

  @IsNotEmpty()
  @IsString()
  password: string;
}
