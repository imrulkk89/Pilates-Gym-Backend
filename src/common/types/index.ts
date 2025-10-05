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

export enum PRICE_ID {
  NO_SHOW_FEE = 'No-Show-Fee',
  SINGLE_CLASS = 'Single-Class',
  LATE_CANCELLATION_FEE = 'Late-Cancellation-Fee', 
}
