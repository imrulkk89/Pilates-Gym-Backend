import { IsNotEmpty, IsString } from 'class-validator';

export class UpcomingSlotsQueryDto {
  @IsNotEmpty()
  @IsString()
  booking_id: string;
}
