import { describe, expect, it, vi } from 'vitest';
import { withFallback } from './with-fallback';

describe('withFallback', () => {
  it('devuelve el valor cuando la carga termina bien', async () => {
    await expect(withFallback(Promise.resolve([1, 2]), [], vi.fn())).resolves.toEqual([1, 2]);
  });

  it('devuelve el valor por defecto y reporta el error cuando la carga falla', async () => {
    const onError = vi.fn();
    const failure = new Error('relation "quote_attachments" does not exist');

    await expect(withFallback(Promise.reject(failure), [], onError)).resolves.toEqual([]);
    expect(onError).toHaveBeenCalledWith(failure);
  });
});
