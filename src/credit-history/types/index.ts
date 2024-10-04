export type CreditHistory = {
  id: string;
  reason: string;
  name: string;
  timezone: string;
  studio_name: string;
  date: Date;
  start_time: string;
  end_time: string;
  created_at: Date;
  updated_at: Date;
};

export type CreditStatus = {
  first_name: string;
  last_name: string;
  email: string;
  plan_name: string;
  billing_period: string;
  allotted_credits: number;
  used_credits: number;
  remaining_credits: number;
  start_date: Date;
  end_date: Date;
};

export type NonExpiryCreditStatus = {
  allotted_credits: number;
  used_credits: number;
  remaining_credits: number;
};
