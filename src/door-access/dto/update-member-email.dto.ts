import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class UpdateMemberEmailDto {
  @IsNotEmpty({ message: 'userId is required and cannot be empty' })
  @IsString({ message: 'userId must be a string' })
  userId: string;

  @IsNotEmpty({ message: 'newEmail is required and cannot be empty' })
  @IsEmail({}, { message: 'newEmail must be a valid email address' })
  newEmail: string;
}
