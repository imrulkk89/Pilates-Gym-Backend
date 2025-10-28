export enum TimeMachineStatus {
  NOT_ENABLED = 'not_enabled',
  IN_PROGRESS = 'in_progress',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export type NullableType<T> = T | null;

export type AppVersionResponse = {
  iOS: number;
  android: number;
  forceUpgrade: boolean;
};

export type ApplicationHealthResponse = {
  status: string;
  version: string;
  timestamp: string;
};

export type SubscriptionWithPlanSet = {
      studio: {
        plan_set: {
          plan_set_prices: {
            price: {
              price_id: string;
            };
          }[];
        } | null;
      } | null;
    } | null;