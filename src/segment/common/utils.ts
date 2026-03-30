/**
 * Flattens an object into a new object where every key is prefixed with
 * `${prefix}_`. Useful when two objects share the same keys and need to be
 * merged into a single flat analytics payload (e.g. Segment → MixPanel),
 * since MixPanel does not fully support nested object properties for
 * filtering, breakdowns, or Lexicon indexing.
 *
 * @example
 * prefixKeys('new', { studio: 'CBD', class_type: 'Reformer' })
 * // → { new_studio: 'CBD', new_class_type: 'Reformer' }
 */
export function prefixKeys<T extends Record<string, unknown>>(
  prefix: string,
  obj: T,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).map(([key, value]) => [`${prefix}_${key}`, value]),
  );
}
