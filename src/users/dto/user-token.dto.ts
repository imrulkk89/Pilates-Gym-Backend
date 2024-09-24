import { IsNotEmpty, IsString } from 'class-validator';

export class UserTokenDto {
  @IsNotEmpty()
  @IsString()
  device_id: string;

  @IsNotEmpty()
  @IsString()
  expo_push_token: string;

  @IsNotEmpty()
  @IsString()
  device_native_token: string;
}
