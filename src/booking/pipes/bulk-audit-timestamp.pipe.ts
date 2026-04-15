import { Injectable, PipeTransform } from '@nestjs/common';
import { BulkCreateBookingDto } from '../dto/bulk-create-booking.dto';
import { AuditTimestampPipe } from './audit-timestamp.pipe';

@Injectable()
export class BulkAuditTimestampPipe
  implements PipeTransform<BulkCreateBookingDto, BulkCreateBookingDto>
{
  private readonly auditPipe = new AuditTimestampPipe();

  transform(value: BulkCreateBookingDto): BulkCreateBookingDto {
    return {
      ...value,
      bookings: value.bookings.map((b) => this.auditPipe.transform(b)),
    };
  }
}
