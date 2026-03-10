import { BadRequestException } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { fromZonedTime } from 'date-fns-tz';
import { buildCreateBookingDto } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import { AuditTimestampPipe } from './audit-timestamp.pipe';

describe('AuditTimestampPipe', () => {
  let pipe: AuditTimestampPipe;
  let captureMessageSpy: jest.SpyInstance;
  let consoleErrorSpy: jest.SpyInstance;

  freezeTime();

  beforeEach(() => {
    pipe = new AuditTimestampPipe();
    captureMessageSpy = jest
      .spyOn(Sentry, 'captureMessage')
      .mockImplementation(() => 'event-id');
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
  });

  afterEach(() => {
    captureMessageSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  it('returns value unchanged when date_string is missing', () => {
    const input = buildCreateBookingDto({
      date_string: undefined,
      studio_timezone: 'Australia/Sydney',
      date: new Date('2030-01-01T00:00:00.000Z'),
    });

    const result = pipe.transform(input);

    expect(result).toBe(input);
  });

  it('returns value unchanged when studio_timezone is missing', () => {
    const input = buildCreateBookingDto({
      date_string: '2030-01-01T10:00:00',
      studio_timezone: undefined,
      date: new Date('2030-01-01T00:00:00.000Z'),
    });

    const result = pipe.transform(input);

    expect(result).toBe(input);
  });

  it('returns value unchanged when date is missing', () => {
    const input = buildCreateBookingDto({
      date_string: '2030-01-01T10:00:00',
      studio_timezone: 'Australia/Sydney',
      date: undefined,
    });

    const result = pipe.transform(input);

    expect(result).toBe(input);
  });

  it('returns corrected date and reports mismatch when client UTC differs from expected UTC', () => {
    const dateString = '2030-01-01T10:00:00';
    const timezone = 'Australia/Sydney';
    const expectedUtc = fromZonedTime(dateString, timezone);
    const clientUtc = new Date(expectedUtc.getTime() + 60_000);

    const result = pipe.transform(
      buildCreateBookingDto({
        date_string: dateString,
        studio_timezone: timezone,
        date: clientUtc,
      }),
    );

    expect(result.date.getTime()).toBe(expectedUtc.getTime());
    expect(captureMessageSpy).toHaveBeenCalledWith(
      'booking-ts-mismatch',
      expect.objectContaining({
        level: 'warning',
      }),
    );
  });

  it('returns value with same timestamp when client UTC matches expected UTC', () => {
    const dateString = '2030-01-01T10:00:00';
    const timezone = 'Australia/Sydney';
    const expectedUtc = fromZonedTime(dateString, timezone);

    const result = pipe.transform(
      buildCreateBookingDto({
        date_string: dateString,
        studio_timezone: timezone,
        date: expectedUtc,
      }),
    );

    expect(result.date.getTime()).toBe(expectedUtc.getTime());
    expect(captureMessageSpy).not.toHaveBeenCalled();
  });

  it('throws BadRequestException for invalid date values', () => {
    expect(() =>
      pipe.transform(
        buildCreateBookingDto({
          date_string: '2030-01-01T10:00:00',
          studio_timezone: 'Australia/Sydney',
          date: new Date('invalid-date'),
        }),
      ),
    ).toThrow(BadRequestException);
  });
});
