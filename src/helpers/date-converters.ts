export const toTimestampInSeconds = (date: Date): number =>
  date.getTime() / 1000;

export const fromTimestampInSeconds = (timestamp: number): Date =>
  new Date(timestamp * 1000);
