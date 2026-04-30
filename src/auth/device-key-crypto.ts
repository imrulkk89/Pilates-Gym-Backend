import * as crypto from 'crypto';

/**
 * Envelope-encrypts biometric device secrets at rest.
 *
 * The server must be able to recover the plaintext secret to compute HMAC
 * signatures during challenge verification, so a one-way hash is unusable.
 * Instead we use AES-256-GCM with a server-held key so a DB dump alone does
 * not yield usable HMAC keys.
 *
 * Envelope format stored in `DeviceKey.secretKey`:
 *   v1:<iv-base64>:<authTag-base64>:<ciphertext-base64>
 *
 * The `v1:` prefix reserves room for future algorithm/key rotation.
 */

// Prefix on every stored envelope. Lets us recognize rows written by this
// scheme and, later, migrate to a new format (`v2:…`) while still being able
// to decrypt existing `v1:…` rows.
const ENVELOPE_VERSION = 'v1';

// AES-256 in Galois/Counter Mode. GCM is an AEAD cipher: every decrypt also
// verifies an auth tag, so any tampering with the stored value is detected
// and `decipher.final()` throws. "256" = 32-byte key.
const ALGORITHM = 'aes-256-gcm';

// AES-256 requires exactly 32 bytes of key material.
const KEY_LENGTH_BYTES = 32;

// 12 bytes is the NIST-recommended IV size for GCM. The IV must be unique
// per (key, message) — we generate a fresh random one on every encrypt, so
// two encryptions of the same plaintext produce different ciphertexts.
const IV_LENGTH_BYTES = 12;

// GCM always produces a 16-byte authentication tag. We store it alongside
// the ciphertext; without it, a decipher can't verify integrity.
const AUTH_TAG_LENGTH_BYTES = 16;

// Env var holding the key (base64 of 32 raw bytes). Generate with:
//   openssl rand -base64 32
const ENV_VAR = 'DEVICE_KEY_ENCRYPTION_KEY';

/**
 * Thrown when the server is misconfigured for device-secret encryption
 * (missing, malformed, or wrong-length `DEVICE_KEY_ENCRYPTION_KEY`).
 *
 * Callers should treat this as a 5xx server fault, not a 4xx client error —
 * every biometric login will fail identically until ops fixes the env var.
 */
export class DeviceKeyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeviceKeyConfigError';
  }
}

// Cached key buffer so we don't re-decode the env var on every call.
// Lazily populated on first encrypt/decrypt so importing this module
// doesn't crash Nest startup in environments where the key isn't needed
// (e.g. unit tests that don't touch biometric auth).
let cachedKey: Buffer | null = null;

function loadKey(): Buffer {
  // Fast path: key already validated and cached.
  if (cachedKey) return cachedKey;

  // Pull the raw string from the process env each time we (re)load.
  const raw = process.env[ENV_VAR];
  if (!raw) {
    // Missing config is a deployment mistake, not a user error — surface a
    // clear message so ops knows exactly what to set.
    throw new DeviceKeyConfigError(
      `env var:${ENV_VAR} is not set. Generate one with: openssl rand -base64 32`,
    );
  }

  // Decode base64 → raw bytes. `Buffer.from(str, 'base64')` is lenient about
  // invalid input (it truncates silently), so the length check below is what
  // actually catches typos/truncation like a dropped `=` padding char.
  let decoded: Buffer;
  try {
    decoded = Buffer.from(raw, 'base64');
  } catch {
    throw new DeviceKeyConfigError(`env var:${ENV_VAR} must be valid base64`);
  }

  // AES-256 requires exactly 32 bytes; anything else is rejected loudly
  // instead of silently producing an undecryptable envelope.
  if (decoded.length !== KEY_LENGTH_BYTES) {
    throw new DeviceKeyConfigError(
      `env var:${ENV_VAR} must decode to ${KEY_LENGTH_BYTES} bytes (got ${decoded.length})`,
    );
  }

  // Cache for subsequent calls — the env var doesn't change at runtime.
  cachedKey = decoded;
  return cachedKey;
}

/** Test-only hook to reset the cached key after mutating process.env. */
export function _resetDeviceKeyCacheForTests(): void {
  cachedKey = null;
}

export function encryptDeviceSecret(plaintext: string): string {
  // Load and validate the wrapping key (throws if misconfigured).
  const key = loadKey();

  // Fresh random IV for this specific encryption. Reusing an IV with the
  // same key in GCM is catastrophic (breaks confidentiality + auth), hence
  // "random every time" rather than a counter or constant.
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);

  // Build the cipher. The `Uint8Array` wrappers exist only to satisfy Node's
  // stricter TS overloads in recent versions; semantically these are the raw
  // key and IV bytes.
  const cipher = crypto.createCipheriv(
    ALGORITHM,
    new Uint8Array(key),
    new Uint8Array(iv),
  );

  // Stream the plaintext through the cipher. For short strings `update` +
  // `final` both return small buffers; we concat them into the full
  // ciphertext. `utf8` matches how we'll decode on the other side.
  const ciphertext = Buffer.concat([
    new Uint8Array(cipher.update(plaintext, 'utf8')),
    new Uint8Array(cipher.final()),
  ]);

  // Must be read *after* `cipher.final()`. This is the integrity tag GCM
  // computes over (key, iv, ciphertext). Storing it is what lets decrypt
  // detect tampering.
  const authTag = cipher.getAuthTag();

  // Pack everything into a single human-readable string. Base64 is used
  // (rather than hex) because it's ~33% shorter and the value is opaque to
  // humans anyway. The colon separator is safe because base64 doesn't
  // produce `:` characters.
  return [
    ENVELOPE_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':');
}

export function decryptDeviceSecret(envelope: string): string {
  // Split the envelope into its four pieces. A malformed or legacy value
  // (e.g. a pre-migration plaintext `Yt+Xr8…=`) will not have a `v1:` prefix
  // or exactly 4 parts and is rejected up front with a clear error.
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error('Unsupported device secret envelope format');
  }

  // Discard the version token; destructure the three base64 payloads.
  const [, ivB64, authTagB64, ciphertextB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');

  // Defensive length checks. `createDecipheriv` would throw on a wrong-sized
  // IV anyway, but these give a more specific error and guard against
  // accidentally passing an attacker-controlled blob into native code.
  if (iv.length !== IV_LENGTH_BYTES) {
    throw new Error('Invalid IV length in device secret envelope');
  }
  if (authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error('Invalid auth tag length in device secret envelope');
  }

  // Same wrapping key used at encrypt time. If the env var has been rotated
  // without re-wrapping rows, `decipher.final()` below will throw — the row
  // is effectively unrecoverable and the device must re-register.
  const key = loadKey();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    new Uint8Array(key),
    new Uint8Array(iv),
  );

  // Tell the decipher what tag to expect. MUST be called before `final()`.
  // If any of (key, iv, ciphertext, tag) has been altered, `final()` throws
  // "Unsupported state or unable to authenticate data" — that's GCM doing
  // its integrity check.
  decipher.setAuthTag(new Uint8Array(authTag));

  // Stream the ciphertext through. `final()` is where the auth tag is
  // verified; if verification fails, nothing is returned and no plaintext
  // ever leaves the function.
  const plaintext = Buffer.concat([
    new Uint8Array(decipher.update(new Uint8Array(ciphertext))),
    new Uint8Array(decipher.final()),
  ]);

  // Back to the base64 string the caller originally encrypted.
  return plaintext.toString('utf8');
}
