import { describe, expect, it, vi } from 'vitest';
import { createSingleSave } from './single-save';

describe('createSingleSave', () => {
  it('un segundo envío no vuelve a guardar, ni mientras guarda ni después', async () => {
    const save = vi.fn<(data: string) => Promise<string>>(async () => 'inv-1');
    const begin = createSingleSave({ save });
    const first = begin('datos');
    expect(begin('datos')).toBeNull();
    expect(await first?.()).toEqual({ id: 'inv-1', attached: true });
    expect(begin('datos')).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['responde que no', vi.fn(async () => false)],
    ['lanza un error', vi.fn(async () => Promise.reject(new Error('sin conexión')))],
  ])('si el adjunto %s, la factura queda guardada y no se vuelve a crear', async (_caso, attach) => {
    const save = vi.fn<(data: string) => Promise<string>>(async () => 'inv-1');
    const begin = createSingleSave({ save, attach });
    expect(await begin('datos')?.()).toEqual({ id: 'inv-1', attached: false });
    expect(attach).toHaveBeenCalledWith('inv-1');
    expect(begin('datos')).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('si no se pudo guardar, no adjunta y deja volver a intentar', async () => {
    const save = vi.fn<(data: string) => Promise<string>>(async () => 'inv-1');
    save.mockRejectedValueOnce(new Error('duplicada'));
    const attach = vi.fn(async () => true);
    const begin = createSingleSave({ save, attach });
    await expect(begin('datos')?.()).rejects.toThrow('duplicada');
    expect(attach).not.toHaveBeenCalled();
    expect(await begin('datos')?.()).toEqual({ id: 'inv-1', attached: true });
  });
});
