import { describe, expect, it } from 'vitest';

import { changePasswordSchema, profileNameSchema } from './schema';

const valid = {
  currentPassword: 'Vieja123',
  newPassword: 'Nueva1234',
  confirmPassword: 'Nueva1234',
  revokeOtherSessions: true,
};

const firstError = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues[0];

describe('profileNameSchema', () => {
  it('recorta espacios y exige nombre y apellido', () => {
    expect(profileNameSchema.parse({ firstName: '  Ana ', lastName: ' Pérez ' })).toEqual({
      firstName: 'Ana',
      lastName: 'Pérez',
    });
    expect(profileNameSchema.safeParse({ firstName: '   ', lastName: 'Pérez' }).success).toBe(false);
  });
});

describe('changePasswordSchema', () => {
  it('acepta una contraseña nueva válida', () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true);
  });

  it('exige que la repetición coincida', () => {
    const result = changePasswordSchema.safeParse({ ...valid, confirmPassword: 'Otra1234' });
    expect(firstError(result)).toMatchObject({ path: ['confirmPassword'], message: 'Las contraseñas no coinciden' });
  });

  it('aplica las reglas del alta: mayúscula y número', () => {
    const result = changePasswordSchema.safeParse({ ...valid, newPassword: 'sinmayus1', confirmPassword: 'sinmayus1' });
    expect(firstError(result)?.message).toBe('Debe contener al menos una mayúscula');
  });

  it('rechaza repetir la contraseña actual', () => {
    const result = changePasswordSchema.safeParse({ ...valid, currentPassword: 'Nueva1234' });
    expect(firstError(result)).toMatchObject({
      path: ['newPassword'],
      message: 'La contraseña nueva tiene que ser distinta de la actual',
    });
  });
});
