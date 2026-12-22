import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArcaEncryptionKeyError, decryptSecret, encryptSecret } from './crypto';

describe('crypto ARCA', () => {
  beforeEach(() => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('cifra y descifra ida y vuelta', () => {
    expect(decryptSecret(encryptSecret('PEM')).toString()).toBe('PEM');
  });

  it('dos cifrados del mismo texto son distintos', () => {
    const a = Buffer.from(encryptSecret('PEM')).toString('hex');
    const b = Buffer.from(encryptSecret('PEM')).toString('hex');
    expect(a).not.toBe(b);
  });

  it('detecta datos alterados', () => {
    const data = encryptSecret('PEM');
    data[data.length - 1] ^= 0xff;
    expect(() => decryptSecret(data)).toThrow();
  });

  it('sin ARCA_ENCRYPTION_KEY tira ArcaEncryptionKeyError', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', '');
    expect(() => encryptSecret('PEM')).toThrow(ArcaEncryptionKeyError);
    expect(() => decryptSecret(new Uint8Array(40))).toThrow(ArcaEncryptionKeyError);
  });
});
