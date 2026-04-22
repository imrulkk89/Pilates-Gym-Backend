import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { Trim } from 'src/common/transformers';
import { DeviceIdDto } from './device-id.dto';

export class VerifyChallengeDto extends DeviceIdDto {
  @IsNotEmpty()
  @IsString()
  @IsUUID()
  @Trim()
  challengeId: string;

  @IsNotEmpty()
  @IsString()
  signature: string;

  @IsOptional()
  @IsString()
  deviceName?: string;
}
