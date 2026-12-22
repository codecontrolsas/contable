import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

export const CREDENTIAL_ENCRYPTION_MISSING =
  'Falta configurar ARCA_ENCRYPTION_KEY en el servidor (64 caracteres hexadecimales).';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

// La clave se lee al usarla, no al cargar el módulo.
function getKey(): Buffer {
  const raw = (process.env.ARCA_ENCRYPTION_KEY ?? '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error(CREDENTIAL_ENCRYPTION_MISSING);
  return Buffer.from(raw, 'hex');
}

export function isCredentialEncryptionReady(): boolean {
  try {
    getKey();
    return true;
  } catch {
    return false;
  }
}

/** Formato: iv(12) + authTag(16) + datos cifrados(N) */
export function encryptCredential(data: Buffer): Buffer {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

export function decryptCredential(data: Buffer): Buffer {
  const key = getKey();
  const iv = data.subarray(0, IV_LENGTH);
  const authTag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = data.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}
