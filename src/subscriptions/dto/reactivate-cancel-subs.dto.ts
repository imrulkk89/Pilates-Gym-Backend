import { IsNotEmpty, IsString } from 'class-validator';

export class ReactivateCancelSubsDto {
  @IsNotEmpty()
  @IsString()
  chargebee_id: string;
}
