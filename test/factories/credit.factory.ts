import { CreditHistory, CreditType } from '@prisma/client';
import { CreditStatus } from 'src/credit-history/types';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildCreditStatus = (
  overrides: DeepPartial<CreditStatus> = {},
): CreditStatus => {
  const baseAllotted = overrides.allotted_credits ?? 12;
  const baseUsed = overrides.used_credits ?? 4;

  return {
    first_name: 'Test',
    last_name: 'User',
    email: 'member@prontopilates.com',
    plan_name: 'Lifestyle',
    billing_period: 'monthly',
    allotted_credits: baseAllotted,
    used_credits: baseUsed,
    remaining_credits: overrides.remaining_credits ?? baseAllotted - baseUsed,
    start_date: new Date('2030-01-01T00:00:00.000Z'),
    end_date: new Date('2030-01-31T23:59:59.999Z'),
    ...overrides,
  };
};

export const buildCreditTransaction = (
  overrides: DeepPartial<CreditHistory> = {},
): CreditHistory => {
  const now = new Date();

  return {
    id: 'credit-history-1',
    reason: 'booking',
    user_id: 'user-1',
    created_at: now,
    updated_at: now,
    credit_type: CreditType.REGULAR,
    ...overrides,
  };
};
