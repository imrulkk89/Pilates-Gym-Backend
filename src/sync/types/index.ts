import { Subscription, Customer, Card } from 'chargebee-typescript/lib/resources';

export type Chargebee = {
  subscription: Subscription;
};

export type UserWithoutSubs = {
  user_id: string;
  email: string;
  chargebee_id: string;
}

export type ChargebeePlanPrice = {
  name: string;
  description: string | null;
  family_id: string;
  type: string;
  total_class: number | null;
  class_price: number | null;
  item_id: string;
  price_id: string;
  price: number;
  pricing_model: string;
  country_id: string;
  entitlements: string[];
  country_name: string;
  tax: number;
  currency: string;
  period: number | null;
  period_unit: string | null;
  status: string;
}

export type SubscriptionCreateInfo = {
  usersWithoutSubs: UserWithoutSubs[];
  chargebeeInfo: ChargebeePlanPrice[];
  surveyId: string;
  studioId: string;
}

export type OrphanUser = {
  user: UserWithoutSubs;
  subscription: Subscription
}

export type SubscriptionListItem = {
  customer: Customer;
  subscription:  Subscription;
  card?: typeof Card;
}

export type SubscriptionList = {
  next_offset: string;
  list: SubscriptionListItem[]
}

