import { OmitType } from '@nestjs/mapped-types';
import { IsNotEmpty, IsString } from 'class-validator';
import { CreateBookingDto } from './create-booking.dto';

export class RescheduleBookingDto extends OmitType(CreateBookingDto, [
  'credit_type',
]) {
  @IsNotEmpty()
  @IsString()
  old_booking_id: string;
}
