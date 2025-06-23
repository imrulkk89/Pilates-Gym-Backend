// audit-timestamp.pipe.ts
import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { fromZonedTime } from 'date-fns-tz';
import { isEqual, isValid } from 'date-fns';
import { CreateBookingDto } from '../dto/create-booking.dto';

@Injectable()
export class AuditTimestampPipe
  implements PipeTransform<CreateBookingDto, CreateBookingDto>
{
  transform(value: CreateBookingDto): CreateBookingDto {
    const { date_string, studio_timezone, date } = value;

    // If any field is missing, fall back to normal validation
    if (!date_string || !studio_timezone || !date) return value;

    // 1- Derive the expected UTC instant
    const expectedUtc = fromZonedTime(date_string, studio_timezone);

    // 2- Compare with what the client sent
    const clientUtc = date; // date converted in validation pipe in CreateBookingDto

    if (!isValid(expectedUtc) || !isValid(clientUtc)) {
      throw new BadRequestException('Invalid date input supplied.');
    }

    if (!isEqual(expectedUtc, clientUtc)) {
      console.error(
        `[TS-AUDIT] TIMESTAMP MISMATCH — correcting silently. ` +
          `clientUtc=${clientUtc.toISOString()} expectedUtc=${expectedUtc.toISOString()} ` +
          `tz=${studio_timezone} date_string=${date_string}`,
      );

      Sentry.captureMessage('booking-ts-mismatch', {
        level: 'warning',
        tags: { tz: studio_timezone },
        extra: { clientUtc, expectedUtc, date_string },
      });
    }

    // 3- Replace dto.date with the verified Date
    return { ...value, date: expectedUtc };
  }
}
