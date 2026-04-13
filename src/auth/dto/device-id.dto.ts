import { IsNotEmpty, IsString, IsUUID } from 'class-validator';
import { Trim } from 'src/common/transformers';

export class DeviceIdDto {
  @IsNotEmpty()
  @IsString()
  @IsUUID()
  @Trim()
  deviceId: string;
}
