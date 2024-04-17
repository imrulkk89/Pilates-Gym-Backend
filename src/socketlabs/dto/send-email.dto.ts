import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class SendEmailDto {
  @IsNotEmpty()
  @IsString()
  email: string;

  @IsOptional()
  @IsString()
  subject: string;

  @IsOptional()
  @IsObject()
  mergeData: object;
}
