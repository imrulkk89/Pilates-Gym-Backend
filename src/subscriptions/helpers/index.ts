import { add } from 'date-fns';

export const addPeriodToDate = (date: Date, period: number, periodUnit: string): Date => {
    return add(date, { [`${periodUnit}s`]: period });
}