import { describe, expect, it } from 'vitest';

import { changePasswordErrorMessage } from './password-errors';

describe('changePasswordErrorMessage', () => {
  it('traduce la contraseña actual incorrecta', () => {
    expect(changePasswordErrorMessage('INVALID_PASSWORD')).toBe('La contraseña actual no es correcta');
  });

  it('explica qué hacer si la cuenta no tiene contraseña', () => {
    expect(changePasswordErrorMessage('CREDENTIAL_ACCOUNT_NOT_FOUND')).toMatch(/Olvidé mi contraseña/);
  });

  it('usa un mensaje genérico para códigos desconocidos', () => {
    expect(changePasswordErrorMessage('ALGO_RARO')).toBe('No se pudo cambiar la contraseña. Probá de nuevo');
    expect(changePasswordErrorMessage(undefined)).toBe('No se pudo cambiar la contraseña. Probá de nuevo');
  });
});
