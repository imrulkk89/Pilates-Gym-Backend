// Local type to handle widening behavior if needed
type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T;

export interface IFeatureFlag {
  isFeatureEnabled(
    featureKey: string,
    defaultValue?: boolean,
  ): Promise<boolean>;
  getValue<T>(flagKey: string, defaultValue: T): Promise<Widen<T>>;
  setAttributes(attributes: Record<string, any>): Promise<void>;
}
