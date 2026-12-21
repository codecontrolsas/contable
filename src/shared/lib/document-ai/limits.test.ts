import { describe, expect, it } from 'vitest';
import { DOCUMENT_AI_MESSAGES } from './errors';
import { documentFileError, MAX_DOCUMENT_BYTES } from './limits';

describe('documentFileError', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])('acepta %s', (type) => {
    expect(documentFileError({ name: 'f', type, size: MAX_DOCUMENT_BYTES })).toBeNull();
  });

  it('rechaza otros tipos y archivos de más de 10 MB con los mensajes del lector', () => {
    expect(documentFileError({ name: 'f.gif', type: 'image/gif', size: 1 })).toBe(
      DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE
    );
    expect(
      documentFileError({ name: 'f.pdf', type: 'application/pdf', size: MAX_DOCUMENT_BYTES + 1 })
    ).toBe(DOCUMENT_AI_MESSAGES.FILE_TOO_LARGE);
  });

  it('sin tipo informado mira la extensión', () => {
    expect(documentFileError({ name: 'foto.JPG', type: '', size: 1 })).toBeNull();
    expect(documentFileError({ name: 'datos.xlsx', type: '', size: 1 })).toBe(
      DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE
    );
  });
});
