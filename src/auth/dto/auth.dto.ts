import { Prisma } from '@prisma/client';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Trim } from 'src/common/transformers';

export class AuthDto implements Partial<Prisma.UserUncheckedCreateInput> {
  @IsNotEmpty()
  @IsString()
  @Trim()
  email: string;

  @IsNotEmpty()
  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  deviceName?: string;
}
