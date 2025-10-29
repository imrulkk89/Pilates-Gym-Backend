import { WeekDay } from '@prisma/client';
import { getHoursStrings } from './get-working-hours-string';

describe('getHoursString', () => {
  // Helper function to create mock opening hours data
  const createOpeningHours = (
    weekdaysInfo: Array<{
      week_day: WeekDay;
      is_open: boolean;
      start_time: string;
      end_time: string;
    }>,
  ) => ({
    id: 'test-id',
    studio_id: 'test-studio-id',
    info: weekdaysInfo,
    created_at: new Date(),
    updated_at: new Date(),
  });

  describe('All days same hours', () => {
    it('should return "Everyday" format when all 7 days have same hours', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual(['Everyday, 9:00 AM - 5:00 PM']);
    });

    it('should not use "Everyday" format when only 6 days have same hours', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual(['Monday-Saturday: 9:00 AM - 5:00 PM']);
    });
  });

  describe('Consecutive days with same hours', () => {
    it('should group consecutive weekdays together including Saturday-Sunday', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '3:00 PM',
        },
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '3:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Monday-Friday: 9:00 AM - 5:00 PM',
        'Saturday-Sunday: 10:00 AM - 3:00 PM',
      ]);
    });

    it('should handle wrap-around groups correctly (Saturday-Sunday-Monday)', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '4:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '4:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '4:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      // Should be "Saturday-Monday" NOT "Sunday-Saturday"
      expect(result).toEqual(['Saturday-Monday: 10:00 AM - 4:00 PM']);
    });

    it('should handle mixed consecutive and individual days', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '2:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '8:00 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '11:00 AM',
          end_time: '4:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Sunday: 10:00 AM - 2:00 PM',
        'Monday-Wednesday: 9:00 AM - 5:00 PM',
        'Thursday: 8:00 AM - 6:00 PM',
        'Friday: 9:00 AM - 5:00 PM',
        'Saturday: 11:00 AM - 4:00 PM',
      ]);
    });
  });

  describe('Individual days with different hours', () => {
    it('should show each day individually when all have different hours', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '2:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '8:00 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '9:30 AM',
          end_time: '5:30 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '8:00 AM',
          end_time: '4:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '11:00 AM',
          end_time: '3:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Sunday: 10:00 AM - 2:00 PM',
        'Monday: 9:00 AM - 5:00 PM',
        'Tuesday: 8:00 AM - 6:00 PM',
        'Wednesday: 9:30 AM - 5:30 PM',
        'Thursday: 8:00 AM - 4:00 PM',
        'Friday: 10:00 AM - 6:00 PM',
        'Saturday: 11:00 AM - 3:00 PM',
      ]);
    });

    it('should show single day when only one day is open', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual(['Tuesday: 9:00 AM - 5:00 PM']);
    });
  });

  describe('Closed days handling', () => {
    it('should return "Closed" when all days are closed', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual(['Closed']);
    });

    it('should ignore closed days and only show open days', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Monday-Tuesday: 9:00 AM - 5:00 PM',
        'Thursday-Friday: 9:00 AM - 5:00 PM',
      ]);
    });
  });

  describe('Day ordering', () => {
    it('should sort days correctly regardless of input order', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '3:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '3:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Monday-Friday: 9:00 AM - 5:00 PM',
        'Saturday-Sunday: 10:00 AM - 3:00 PM',
      ]);
    });
  });

  describe('Edge cases', () => {
    it('should return empty array when opening hours is null', () => {
      const result = getHoursStrings(null as any);
      expect(result).toEqual([]);
    });

    it('should return empty array when info is null', () => {
      const openingHours = {
        id: 'test-id',
        studio_id: 'test-studio-id',
        info: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([]);
    });

    it('should return empty array when info is empty array', () => {
      const openingHours = createOpeningHours([]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([]);
    });

    it('should handle non-consecutive days with same hours', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '9:00 AM',
          end_time: '5:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Tuesday: 9:00 AM - 5:00 PM',
        'Thursday: 9:00 AM - 5:00 PM',
        'Saturday-Sunday: 9:00 AM - 5:00 PM',
      ]);
    });
  });

  describe('Real-world scenarios', () => {
    it('should handle typical business hours (Monday-Friday)', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: true,
          start_time: '5:45 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: true,
          start_time: '5:45 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: true,
          start_time: '5:45 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: true,
          start_time: '5:45 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: true,
          start_time: '5:45 AM',
          end_time: '6:00 PM',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual(['Monday-Friday: 5:45 AM - 6:00 PM']);
    });

    it('should handle weekend-only business with same hours (Saturday-Sunday consecutive)', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '4:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '4:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual(['Saturday-Sunday: 10:00 AM - 4:00 PM']);
    });

    it('should handle weekend-only business with different hours', () => {
      const openingHours = createOpeningHours([
        {
          week_day: WeekDay.SUNDAY,
          is_open: true,
          start_time: '10:00 AM',
          end_time: '4:00 PM',
        },
        {
          week_day: WeekDay.MONDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.TUESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.WEDNESDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.THURSDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.FRIDAY,
          is_open: false,
          start_time: '',
          end_time: '',
        },
        {
          week_day: WeekDay.SATURDAY,
          is_open: true,
          start_time: '11:00 AM',
          end_time: '5:00 PM',
        },
      ]);

      const result = getHoursStrings(openingHours);
      expect(result).toEqual([
        'Sunday: 10:00 AM - 4:00 PM',
        'Saturday: 11:00 AM - 5:00 PM',
      ]);
    });
  });
});
