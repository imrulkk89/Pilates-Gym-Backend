export const parsePlainObject = (
  value: unknown,
): Record<string, any> | undefined => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, any>;
  }
  return undefined;
};
