import { Subscription } from '@prisma/client';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildSubscription = (
  overrides: DeepPartial<Subscription> = {},
): Subscription => {
  const now = new Date();

  return {
    id: 'subscription-1',
    chargebee_id: 'cb_sub_lifestyle_1',
    survey_id: 'survey-1',
    studio_id: 'studio-1',
    user_id: 'user-1',
    item: 'lifestyle-plan',
    switch_item: null,
    switch_date: null,
    price_ids: ['lifestyle-plan-monthly'],
    all_access: null,
    start_date: new Date('2030-01-01T00:00:00.000Z'),
    end_date: new Date('2030-01-31T23:59:59.999Z'),
    activated_date: null,
    pause_date: null,
    resume_date: null,
    next_billing_date: new Date('2030-02-01T00:00:00.000Z'),
    credit_start_date: new Date('2030-01-01T00:00:00.000Z'),
    credit_end_date: new Date('2030-01-31T23:59:59.999Z'),
    meta_data: null,
    status: SubscriptionStatus.ACTIVE,
    initial_status: SubscriptionStatus.ACTIVE,
    trial_at_signup: false,
    future_at_signup: false,
    created_at: now,
    updated_at: now,
    billing_period: 'monthly',
    tax_rate: null,
    sub_total: null,
    total: null,
    coupon: null,
    coupon_applied_at: null,
    coupon_expire_at: null,
    pause_type: null,
    next_billing_details: null,
    cancelled_at: null,
    client_user_agent: null,
    click_ids: null,
    browser_ids: null,
    ...overrides,
  };
};
