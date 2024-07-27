import { add } from 'date-fns';

export const addPeriodToDate = (date: Date, period: number, periodUnit: string): Date => {
    switch (periodUnit) {
        case 'day':
          return add(date, { days: period });
        case 'week':
          return add(date, { weeks: period });
        case 'month':
          return add(date, { months: period });
        case 'year':
          return add(date, { years: period });
        default:
          throw new Error('Invalid period unit');
      }
}