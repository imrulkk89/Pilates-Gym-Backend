import { CreditHistory, CreditType } from '@pronto-pilates/pronto-database';
import { addDays, subDays } from 'date-fns';
import { CreditStatus } from 'src/credit-history/types';

export const mockCreditStatus: CreditStatus = {
  first_name: 'Test',
  last_name: 'Test',
  email: 'test@test.com',
  plan_name: 'Lifestyle-Plan',
  billing_period: 'month',
  allotted_credits: 11,
  used_credits: 0,
  remaining_credits: 11,
  start_date: subDays(new Date(), 7),
  end_date: addDays(new Date(), 7),
};

export const mockCreditTransaction: CreditHistory = {
  id: '123',
  reason: 'booking',
  user_id: '123',
  created_at: new Date(),
  updated_at: new Date(),
  credit_type: CreditType.REGULAR,
};
