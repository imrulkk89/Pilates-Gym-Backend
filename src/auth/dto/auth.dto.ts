import { Prisma } from '@pronto-pilates/pronto-database';
import { IsNotEmpty, IsString } from 'class-validator';
import { Trim } from 'src/common/transformers';

export class AuthDto implements Partial<Prisma.UserUncheckedCreateInput> {
  @IsNotEmpty()
  @IsString()
  @Trim()
  email: string;

  @IsNotEmpty()
  @IsString()
  password: string;
}
