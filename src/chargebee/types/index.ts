import { Prisma } from '@prisma/client';
import {
  Card,
  Customer,
  Subscription,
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
  period: number;
  period_unit: string;
  status: string;
};

export type ChargebeeSubscriptionUpdateOptions = {
  applyAtTermEnd?: boolean;
  forceTermReset?: boolean;
  endTrial?: boolean;
  couponIds?: string[];
};

export type ChargebeeInfoWithItemDetails = Prisma.ChargebeeInfoGetPayload<{
  include: {
    item_details: true;
  };
}>;

export type ChargebeeItemWithChargebee = Prisma.ChargebeeItemGetPayload<{
  include: {
    chargebee: true;
  };
}>;

export type PlanSetPriceWithDetails = Prisma.PlanSetPriceGetPayload<{
  include: {
    price: {
      include: {
        chargebee: true;
      };
    };
  };
}>;

export type ShopItem = {
  order: number;
  id: string;
  name: string;
  item_id: string;
  price_id: string;
  total_class: number | null;
  class_price: number | null;
  price: number;
  tax: number;
  period_unit: 'month' | 'year' | null;
  meta_data: Prisma.JsonValue;
}

export enum PRICE_ID {
  NO_SHOW_FEE = 'No-Show-Fee',
  SINGLE_CLASS = 'Single-Class',
  LATE_CANCELLATION_FEE = 'Late-Cancellation-Fee', 
}

export * from './chargebee-estimate.types';
