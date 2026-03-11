import { IsNotEmpty, IsString } from 'class-validator';
import { CreateBookingDto } from './create-booking.dto';

export class RescheduleBookingDto extends CreateBookingDto {
  @IsNotEmpty()
  @IsString()
  old_booking_id: string;
}
