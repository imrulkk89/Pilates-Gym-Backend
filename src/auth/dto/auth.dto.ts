import { Prisma } from '@prisma/client';
import { IsNotEmpty, IsString } from 'class-validator';
import { Transform } from 'class-transformer';

export class AuthDto implements Partial<Prisma.UserUncheckedCreateInput> {
  @IsNotEmpty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  email: string;

  @IsNotEmpty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  password: string;
}
