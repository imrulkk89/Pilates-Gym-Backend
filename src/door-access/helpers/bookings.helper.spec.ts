import { BookingsHelper } from './bookings.helper';
import { buildBooking, buildClassInstance } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';

describe('BookingsHelper', () => {
  let helper: BookingsHelper;

  const buildBookingWithClass = (
    id: string,
    startTime: string,
    endTime: string,
    startDateIso: string,
  ) => ({
    ...buildBooking({
      id,
      date: new Date(startDateIso),
      studio_id: 'studio-1',
    }),
    class: buildClassInstance({
      start_time: startTime,
      end_time: endTime,
    }),
    activity: [],
  });

  freezeTime('2030-01-01T08:45:00.000Z');

  beforeEach(() => {
    helper = new BookingsHelper();
  });

  describe('filterConsecutiveBookings', () => {
    it('returns single booking when it is within the unlock window', () => {
      const booking = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
      );

      expect(helper.filterConsecutiveBookings([booking], 'UTC')).toEqual([
        booking,
      ]);
    });

    it('returns both bookings when they are consecutive (end of first = start of second)', () => {
      const a = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
      );
      const b = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
      );

      expect(helper.filterConsecutiveBookings([b, a], 'UTC')).toEqual([a, b]);
    });

    it('chains three consecutive bookings', () => {
      const a = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
      );
      const b = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
      );
      const c = buildBookingWithClass(
        'booking-c',
        '10:40',
        '11:30',
        '2030-01-01T10:40:00.000Z',
      );

      expect(helper.filterConsecutiveBookings([c, a, b], 'UTC')).toEqual([
        a,
        b,
        c,
      ]);
    });

    it('does not include non-consecutive booking (gap between classes)', () => {
      const a = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
      );
      const b = buildBookingWithClass(
        'booking-b',
        '10:00',
        '10:50',
        '2030-01-01T10:00:00.000Z',
      );

      expect(helper.filterConsecutiveBookings([a, b], 'UTC')).toEqual([a]);
    });

    it('returns empty array when no booking is within unlock window', () => {
      const booking = buildBookingWithClass(
        'booking-a',
        '12:00',
        '12:50',
        '2030-01-01T12:00:00.000Z',
      );

      expect(helper.filterConsecutiveBookings([booking], 'UTC')).toEqual([]);
    });

    it('skips bookings with missing class data', () => {
      const booking = {
        ...buildBooking({
          id: 'booking-a',
          date: new Date('2030-01-01T09:00:00.000Z'),
          studio_id: 'studio-1',
        }),
        class: null,
        activity: [],
      };

      expect(helper.filterConsecutiveBookings([booking as any], 'UTC')).toEqual(
        [],
      );
    });
  });

  describe('calculateBookingEndTime', () => {
    it('calculates end time correctly for standard class', () => {
      const end = helper.calculateBookingEndTime(
        new Date('2030-01-01T09:00:00.000Z'),
        '09:50',
        'UTC',
      );
      expect(end.toISOString()).toBe('2030-01-01T09:50:00.000Z');
    });

    it('throws for invalid end time string', () => {
      expect(() =>
        helper.calculateBookingEndTime(
          new Date('2030-01-01T09:00:00.000Z'),
          'invalid',
          'UTC',
        ),
      ).toThrow();
    });
  });
});
