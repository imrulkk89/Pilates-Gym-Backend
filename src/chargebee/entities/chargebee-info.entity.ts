import { ChargebeeInfo } from '@prisma/client';

export class Chargebee implements ChargebeeInfo {
  id: number;

  item_id: string;

  name: string;

  description: string;

  family_id: string;

  type: string;

  price_id: string;

  price: number;

  pricing_model: string;

  currency: string;

  period: number;

  period_unit: string;

  status: string;

  created_at: Date;

  updated_at: Date;
}
