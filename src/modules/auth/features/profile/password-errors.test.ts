import { describe, expect, it } from 'vitest';

import { changePasswordErrorMessage } from './password-errors';

const GENERIC = 'No se pudo cambiar la contraseña. Probá de nuevo';

describe('changePasswordErrorMessage', () => {
  it('traduce la contraseña actual incorrecta', () => {
    expect(changePasswordErrorMessage({ code: 'INVALID_PASSWORD', status: 400 })).toBe(
      'La contraseña actual no es correcta'
    );
  });

  it('explica qué hacer si la cuenta no tiene contraseña', () => {
    expect(changePasswordErrorMessage({ code: 'CREDENTIAL_ACCOUNT_NOT_FOUND' })).toMatch(/Olvidé mi contraseña/);
  });

  it('un 401 sin código es una sesión vencida', () => {
    expect(changePasswordErrorMessage({ status: 401 })).toMatch(/Tu sesión venció/);
  });

  it('usa un mensaje genérico para códigos desconocidos o fallos de red', () => {
    expect(changePasswordErrorMessage({ code: 'ALGO_RARO', status: 500 })).toBe(GENERIC);
    expect(changePasswordErrorMessage(undefined)).toBe(GENERIC);
  });
});
