import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  CREDENTIAL_ENCRYPTION_MISSING,
  decryptCredential,
  encryptCredential,
  isCredentialEncryptionReady,
} from './credentials.server';

describe('credentials.server', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('ida y vuelta devuelve el mismo Buffer', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
    const data = Buffer.from('secreto-123');
    expect(decryptCredential(encryptCredential(data)).equals(data)).toBe(true);
  });

  it('dos cifrados del mismo dato difieren', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
    const data = Buffer.from('secreto-123');
    expect(encryptCredential(data).equals(encryptCredential(data))).toBe(false);
  });

  it('usa el formato iv(12) + authTag(16) + datos', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
    expect(encryptCredential(Buffer.from('abc')).length).toBe(12 + 16 + 3);
  });

  it('alterar un byte hace fallar el descifrado', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
    const enc = encryptCredential(Buffer.from('secreto-123'));
    enc[enc.length - 1] ^= 0xff;
    expect(() => decryptCredential(enc)).toThrow();
  });

  it.each(['', 'xyz'])('con clave %j no está lista y lanza', (key) => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', key);
    expect(isCredentialEncryptionReady()).toBe(false);
    expect(() => encryptCredential(Buffer.from('x'))).toThrow(CREDENTIAL_ENCRYPTION_MISSING);
    expect(() => decryptCredential(Buffer.alloc(40))).toThrow(CREDENTIAL_ENCRYPTION_MISSING);
  });

  it('tolera un salto de línea o espacios alrededor de la clave', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64) + '\n');
    expect(isCredentialEncryptionReady()).toBe(true);
    const data = Buffer.from('secreto-123');
    expect(decryptCredential(encryptCredential(data)).equals(data)).toBe(true);
    vi.stubEnv('ARCA_ENCRYPTION_KEY', '  ' + 'a'.repeat(64) + ' ');
    expect(isCredentialEncryptionReady()).toBe(true);
  });

  it('con clave válida está lista', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
    expect(isCredentialEncryptionReady()).toBe(true);
  });

  it('no descifra con otra clave', () => {
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64));
    const enc = encryptCredential(Buffer.from('secreto-123'));
    vi.stubEnv('ARCA_ENCRYPTION_KEY', 'b'.repeat(64));
    expect(() => decryptCredential(enc)).toThrow();
  });
});
