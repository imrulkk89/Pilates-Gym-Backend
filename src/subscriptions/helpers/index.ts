import { add } from 'date-fns';

export const addPeriodToDate = (
  date: Date,
  period: number,
  periodUnit: string,
  {
    discount_type,
    discount_value,
  }: { discount_type: string; discount_value: number },
): Date => {
  // If no period, return existing date
  if (!period) return date;

  // If not 100% discount, show next month value
  if (discount_type === 'percentage' && discount_value !== 100) return date;

  return add(date, { [`${periodUnit}s`]: period });
};
