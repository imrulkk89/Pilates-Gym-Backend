/**
 * Allow-listed keys for ad attribution passed through signup and stored on the
 * `Subscription` model (`click_ids` / `browser_ids` JSON columns).
 *
 * Keep in sync with `CLICK_ID_PARAMS` / `BROWSER_ID_PARAMS` in
 * `src/scripts/scripts/pricingWidget.ts`. As pricingWidget is used as a JS Snippet
 * on a WordPress site, we cannot extract this to a shared helper.
 */
export const ALLOWED_TRACKING_KEYS = new Set([
  'fbclid',
  'fbc',
  'gclid',
  'gclsrc',
  'dclid',
  'ttclid',
  'msclkid',
  'li_fat_id',
  'twclid',
  'ScCid',
  'epik',
  'fbp',
]);

/**
 * Returns only allow-listed string values from a loose object (e.g. DTO or JSON).
 *
 * **Why `unknown` instead of `object | undefined`:** this helper is used both
 * for request DTO fields and for Prisma `Json` columns (`JsonValue | null`).
 * `unknown` is the usual input type for “sanitize untrusted input” helpers: it
 * accepts any runtime value without forcing callers to cast, and we narrow with
 * `typeof` checks (note: in JS, `typeof null === 'object'`, so the `!raw` guard
 * is required for `null`).
 */
export function sanitizeTrackingIds(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (ALLOWED_TRACKING_KEYS.has(key) && typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Like {@link sanitizeTrackingIds}, but returns `null` when there are no
 * allow-listed keys so persistence can store SQL `NULL` instead of the empty
 * JSON object `{}`.
 */
export function sanitizeTrackingIdsOrNull(
  raw: unknown,
): Record<string, string> | null {
  const cleaned = sanitizeTrackingIds(raw);
  return Object.keys(cleaned).length ? cleaned : null;
}
