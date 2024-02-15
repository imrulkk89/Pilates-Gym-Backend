import { IsNotEmpty, IsString } from 'class-validator';

export class ReactivateSubsDto {
  @IsNotEmpty()
  @IsString()
  chargebee_id: string;
}
