import { IsUUID } from 'class-validator';

export class RequestSupportFollowUpDto {
  @IsUUID('4', { message: 'Invalid booking ID format' })
  booking_id: string;
}
