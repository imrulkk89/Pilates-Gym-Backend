import { User } from '@pronto-pilates/pronto-database';

export type KisiCommonMetricsDetails = {
  user: User;
  metrics: {
    member_email: string;
    member_name: string;
    plan: string;
    plan_cadence: string;
    all_access: boolean;
    renewal_date: Date | null;
  };
};
