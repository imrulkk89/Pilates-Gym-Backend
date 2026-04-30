import * as crypto from 'crypto';
import {
  _resetDeviceKeyCacheForTests,
  decryptDeviceSecret,
  encryptDeviceSecret,
} from './device-key-crypto';

describe('device-key-crypto', () => {
  const validKey = crypto.randomBytes(32).toString('base64');
  const originalKey = process.env.DEVICE_KEY_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.DEVICE_KEY_ENCRYPTION_KEY = validKey;
    _resetDeviceKeyCacheForTests();
  });

  afterAll(() => {
    if (originalKey === undefined) {
      delete process.env.DEVICE_KEY_ENCRYPTION_KEY;
    } else {
      process.env.DEVICE_KEY_ENCRYPTION_KEY = originalKey;
    }
    _resetDeviceKeyCacheForTests();
  });

  it('round-trips a secret through encrypt/decrypt', () => {
    const secret = crypto.randomBytes(32).toString('base64');

    const envelope = encryptDeviceSecret(secret);
    const recovered = decryptDeviceSecret(envelope);

    expect(recovered).toBe(secret);
  });

  it('produces a fresh IV on every encrypt call', () => {
    const secret = 'identical plaintext';

    const envelopeA = encryptDeviceSecret(secret);
    const envelopeB = encryptDeviceSecret(secret);

    expect(envelopeA).not.toBe(envelopeB);
    expect(decryptDeviceSecret(envelopeA)).toBe(secret);
    expect(decryptDeviceSecret(envelopeB)).toBe(secret);
  });

  it('emits envelopes tagged with v1 and four colon-delimited parts', () => {
    const envelope = encryptDeviceSecret('hello');
    const parts = envelope.split(':');

    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v1');
  });

  it('rejects envelopes with an unknown version prefix', () => {
    const envelope = encryptDeviceSecret('hello').replace(/^v1:/, 'v2:');

    expect(() => decryptDeviceSecret(envelope)).toThrow(
      /Unsupported device secret envelope/,
    );
  });

  it('fails decryption when the ciphertext is tampered with', () => {
    const envelope = encryptDeviceSecret('hello');
    const [version, iv, tag, ct] = envelope.split(':');
    const tamperedCt = Buffer.from(ct, 'base64');
    tamperedCt[0] ^= 0x01;
    const tampered = [
      version,
      iv,
      tag,
      tamperedCt.toString('base64'),
    ].join(':');

    expect(() => decryptDeviceSecret(tampered)).toThrow();
  });

  it('fails decryption when the auth tag is tampered with', () => {
    const envelope = encryptDeviceSecret('hello');
    const [version, iv, tag, ct] = envelope.split(':');
    const tamperedTag = Buffer.from(tag, 'base64');
    tamperedTag[0] ^= 0x01;
    const tampered = [
      version,
      iv,
      tamperedTag.toString('base64'),
      ct,
    ].join(':');

    expect(() => decryptDeviceSecret(tampered)).toThrow();
  });

  it('throws a clear error when DEVICE_KEY_ENCRYPTION_KEY is missing', () => {
    delete process.env.DEVICE_KEY_ENCRYPTION_KEY;
    _resetDeviceKeyCacheForTests();

    expect(() => encryptDeviceSecret('hello')).toThrow(
      /DEVICE_KEY_ENCRYPTION_KEY is not set/,
    );
  });

  it('throws when DEVICE_KEY_ENCRYPTION_KEY is the wrong length', () => {
    process.env.DEVICE_KEY_ENCRYPTION_KEY = Buffer.from('too short')
      .toString('base64');
    _resetDeviceKeyCacheForTests();

    expect(() => encryptDeviceSecret('hello')).toThrow(
      /must decode to 32 bytes/,
    );
  });
});
