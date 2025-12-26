import { BookingService } from 'src/booking/booking.service';
import { subMinutes } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { UNLOCK_WINDOW_MINUTES_BEFORE_START } from './door-access.constants';
import { getTodayDateRangeInUtc } from 'src/helpers/date-converters';

/**
 * Helper class for handling booking-related operations during door unlock.
 * Encapsulates booking lookup and check-in validation logic.
 */
export class BookingsHelper {
  constructor(
    private readonly bookingService: BookingService,
  ) {}

  /**
   * Checks if current time is within the unlock window for any booking at the specified studio.
   * Filters bookings by studio.id, finds the most recent booking, and checks if nowUtc is within unlock window.
   *
   * @param studio - Studio object with timezone and id
   * @param bookingsAtStudioToday - Array of bookings today for the specified studio
   * @returns true if current time is within unlock window for any booking at this studio, false otherwise
   */
  async isWithinUnlockWindow(
    studio: any,
    bookingsAtStudioToday: any[],
  ): Promise<boolean> {

    if (bookingsAtStudioToday.length === 0) {
      return false;
    }

    // Get current time in UTC
    const { nowUtc } = getTodayDateRangeInUtc(studio.timezone);
    const currentTime = nowUtc;

    // Find bookings within unlock window
    const validBookings = bookingsAtStudioToday.filter((booking) => {
      // Validate required fields exist
      if (!booking?.date || !booking?.class?.end_time) {
        return false;
      }

      const bookingStartUtc = booking.date;

      // Validate bookingStartUtc is a valid Date
      if (!(bookingStartUtc instanceof Date) || isNaN(bookingStartUtc.getTime())) {
        return false;
      }

      // Calculate booking end time - handle errors gracefully
      let bookingEndUtc: Date;
      try {
        bookingEndUtc = this.calculateBookingEndTime(
          bookingStartUtc,
          booking.class.end_time,
          studio.timezone,
        );

        // Validate calculated end time is valid
        if (!(bookingEndUtc instanceof Date) || isNaN(bookingEndUtc.getTime())) {
          return false;
        }
      } catch (error) {
        return false;
      }

      // Calculate unlock window start time (X minutes before booking start)
      const unlockWindowStartTime = subMinutes(
        bookingStartUtc,
        UNLOCK_WINDOW_MINUTES_BEFORE_START,
      );

      // Check if current time is within the unlock window
      // Window: X minutes before start <= currentTime <= end of class
      return (
        currentTime >= unlockWindowStartTime && currentTime <= bookingEndUtc
      );
    });

    return validBookings.length > 0;
  }

  /**
   * Filters out bookings that have already ended.
   * Only includes bookings where currentTime <= bookingEndUtc.
   * 
   * @param bookingsToday - Array of bookings for today
   * @param timezone - Studio timezone (e.g., 'America/New_York')
   * @returns Array of bookings that haven't ended yet
   */
  filterActiveBookings(
    bookingsToday: any[],
    timezone: string,
  ): any[] {
    const { nowUtc: currentTimeUtc } = getTodayDateRangeInUtc(timezone);

    return bookingsToday.filter((booking) => {
      try {
        const bookingEndUtc = this.calculateBookingEndTime(
          booking.date,
          booking.class.end_time,
          timezone,
        );

        // Only include bookings that haven't ended yet
        return currentTimeUtc <= bookingEndUtc;
      } catch (error) {
        // Skip bookings with invalid end time calculation
        return false;
      }
    });
  }

  /**
   * Calculates the booking end time in UTC from booking start time and class end time.
   * @param bookingStartUtc - Booking start time in UTC
   * @param endTimeString - Class end time as string (e.g., "10:00") in studio timezone
   * @param timezone - Studio timezone (e.g., 'America/New_York')
   * @returns Booking end time in UTC
   * @throws Error if endTimeString is invalid or cannot be parsed
   */
  private calculateBookingEndTime(
    bookingStartUtc: Date,
    endTimeString: string,
    timezone: string,
  ): Date {
    // Validate inputs
    if (!endTimeString || typeof endTimeString !== 'string') {
      throw new Error(`Invalid endTimeString: "${endTimeString}"`);
    }

    // Parse the end time string (format: "HH:mm")
    const trimmed = endTimeString.trim();
    const parts = trimmed.split(':');
    
    // Assert there are exactly two parts
    if (parts.length !== 2) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - expected format "HH:mm"`);
    }

    // Convert both parts to numbers
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);

    // Validate they are not NaN
    if (isNaN(hours) || isNaN(minutes)) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - hours and minutes must be numbers`);
    }

    // Validate hours is between 0 and 23
    if (hours < 0 || hours > 23 || !Number.isInteger(hours)) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - hours must be an integer between 0 and 23`);
    }

    // Validate minutes is between 0 and 59
    if (minutes < 0 || minutes > 59 || !Number.isInteger(minutes)) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - minutes must be an integer between 0 and 59`);
    }

    // Convert booking start time to studio timezone to get the date
    const bookingStartZoned = toZonedTime(bookingStartUtc, timezone);

    // Create end time in studio timezone with the same date as booking start
    const bookingEndZoned = new Date(bookingStartZoned);
    bookingEndZoned.setHours(hours, minutes, 0, 0);

    // Convert back to UTC
    return fromZonedTime(bookingEndZoned, timezone);
  }
}

