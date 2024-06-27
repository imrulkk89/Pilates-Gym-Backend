import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export class SendEmailDto {
  @IsNotEmpty()
  @IsString()
  email: string;

  @IsOptional()
  @IsString()
  subject: string;

  @IsOptional()
  @IsInt()
  templateId: number;

  @IsOptional()
  @IsString()
  fromEmail: string;

  @IsOptional()
  @IsString()
  fromName: string;

  @IsOptional()
  @IsObject()
  mergeData: object;
}
