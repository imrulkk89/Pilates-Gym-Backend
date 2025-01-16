import {
  Subscription,
  Customer,
  Card,
} from 'chargebee-typescript/lib/resources';

export type SubscriptionListItem = {
  customer: Customer;
  subscription: Subscription;
  card?: Card;
};

export type SubscriptionList = {
  next_offset: string;
  list: SubscriptionListItem[];
};

export type ChargebeeRequestOptions = {
  headers?: any;
};
