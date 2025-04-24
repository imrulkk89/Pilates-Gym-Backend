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
