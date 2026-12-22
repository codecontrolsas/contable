import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export class ArcaEncryptionKeyError extends Error {
  constructor() {
    super('ARCA_ENCRYPTION_KEY no está configurada o no es válida (se esperan 64 caracteres hex)');
    this.name = 'ArcaEncryptionKeyError';
  }
}

// La clave se lee en cada llamado (no a nivel de módulo) para poder stubear el entorno en tests.
function getKey(): Buffer {
  const hex = process.env.ARCA_ENCRYPTION_KEY;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) throw new ArcaEncryptionKeyError();
  return Buffer.from(hex, 'hex');
}

/** Cifra con AES-256-GCM. Formato: iv(12) + tag(16) + datos cifrados. */
export function encryptSecret(plain: Buffer | string): Uint8Array {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
}

/** Descifra datos producidos por encryptSecret. Tira si fueron alterados. */
export function decryptSecret(data: Uint8Array): Buffer {
  const key = getKey();
  const buf = Buffer.from(data);
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = buf.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}
