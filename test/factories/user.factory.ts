import { DoorAccessProviderType, User } from '@prisma/client';
import { buildSubscription } from './subscription.factory';
import { UserWithSubscription } from 'src/users/types';
import { DeepPartial } from 'test/utils/deep-partial';

type UserCountry = NonNullable<UserWithSubscription['country']>;
type UserSubscription = NonNullable<UserWithSubscription['subscription']>;

type UserCountryOverrides = Omit<
  DeepPartial<UserCountry>,
  'door_access_provider'
> & {
  door_access_provider?: DeepPartial<
    NonNullable<UserCountry['door_access_provider']>
  >;
};

type UserSubscriptionOverrides = Omit<
  DeepPartial<UserSubscription>,
  'chargebee'
> & {
  chargebee?: DeepPartial<UserSubscription['chargebee']>;
};

type UserWithSubscriptionOverrides = Omit<
  DeepPartial<UserWithSubscription>,
  'country' | 'subscription'
> & {
  country?: UserCountryOverrides;
  subscription?: UserSubscriptionOverrides;
};

export const buildUser = (overrides: DeepPartial<User> = {}): User => {
  const now = new Date();

  return {
    id: 'user-1',
    first_name: 'Test',
    last_name: 'User',
    email: 'test@example.com',
    chargebee_id: 'cb_cus_user_1',
    kisi_id: null,
    verkada_id: null,
    phone: null,
    password: 'password',
    refresh_token: null,
    reset_token: null,
    birth_date: new Date('1990-01-01T00:00:00.000Z'),
    card_type: null,
    masked_card_number: null,
    card_exp_month: null,
    card_exp_year: null,
    address_line_1: null,
    address_line_2: null,
    town_suburb: null,
    state: null,
    postcode: null,
    emergency_name: null,
    emergency_phone: null,
    marketing_email: false,
    marketing_sms: false,
    status: 'active',
    regular_credits: 0,
    non_expiring_credits: 0,
    has_late_cancellation: false,
    tokens: null,
    invite_code: 'invite-code-1',
    created_at: now,
    updated_at: now,
    deleted_at: null,
    billing_address: null,
    country_id: 'country-au',
    is_pronto_60_member: false,
    preferences: null,
    ...overrides,
  };
};

export const buildUserWithSubscription = (
  overrides: UserWithSubscriptionOverrides = {},
): UserWithSubscription => {
  const baseUser = buildUser();
  const now = new Date();
  const {
    country: countryOverrides,
    subscription: subscriptionOverrides,
    ...userOverrides
  } = overrides;

  const resolvedUser = {
    ...baseUser,
    ...userOverrides,
  } as UserWithSubscription;
  const countryId = resolvedUser.country_id ?? 'country-au';
  const resolvedUserId = resolvedUser.id;
  const resolvedChargebeeId = resolvedUser.chargebee_id;

  const userWithSubscription = {
    ...resolvedUser,
    country: {
      id: countryId,
      name: 'Australia',
      country_code: 'AU',
      currency: 'AUD',
      require_billing_address: false,
      enable_all_access: false,
      language: 'en',
      date_format: 'dd/MM/yyyy',
      time_format: 'HH:mm',
      regional_urls: null,
      created_at: now,
      updated_at: now,
      terms_url: 'https://prontopilates.com/terms',
      privacy_url: 'https://prontopilates.com/privacy',
      door_access_provider: {
        id: 'door-access-provider-au',
        country_id: countryId,
        name: DoorAccessProviderType.KISI,
        config: { group_id: 'group-1' },
        created_at: now,
        updated_at: now,
      },
    },
    subscription: {
      ...buildSubscription({
        user_id: resolvedUserId,
        studio_id: 'studio-1',
        chargebee_id: resolvedChargebeeId,
        item: 'lifestyle-plan',
      }),
      chargebee: {
        id: 'chargebee-info-1',
        order: 1,
        item_id: 'lifestyle-plan',
        name: 'Lifestyle Plan',
        description: null,
        family_id: 'family-1',
        type: 'plan',
        total_class: 12,
        class_price: 18,
        status: 'active',
        created_at: now,
        updated_at: now,
        meta_data: null,
      },
    },
  };

  return {
    ...userWithSubscription,
    country: {
      ...userWithSubscription.country,
      ...countryOverrides,
    },
    subscription: {
      ...userWithSubscription.subscription,
      ...subscriptionOverrides,
      user_id: resolvedUserId,
      chargebee_id: resolvedChargebeeId,
      chargebee: {
        ...userWithSubscription.subscription.chargebee,
        ...subscriptionOverrides?.chargebee,
      },
    },
  } as UserWithSubscription;
};
