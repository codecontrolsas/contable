import { describe, expect, it } from 'vitest';
import { UserFacingError, toActionResult } from './action-result';

describe('toActionResult', () => {
  it('devuelve los datos cuando la acción termina bien', async () => {
    await expect(toActionResult(async () => ({ id: 'a1' }), 'No se pudo subir el archivo')).resolves.toEqual({
      ok: true,
      data: { id: 'a1' },
    });
  });

  it('devuelve el mensaje de un error pensado para el usuario', async () => {
    const result = await toActionResult(async () => {
      throw new UserFacingError('Solo se permiten archivos PDF');
    }, 'No se pudo subir el archivo');
    expect(result).toEqual({ ok: false, error: 'Solo se permiten archivos PDF' });
  });

  it('oculta los errores internos detrás del mensaje genérico', async () => {
    const result = await toActionResult(async () => {
      throw new Error('S3 timeout: connect ECONNREFUSED 10.0.0.1');
    }, 'No se pudo subir el archivo');
    expect(result).toEqual({ ok: false, error: 'No se pudo subir el archivo' });
  });
});
