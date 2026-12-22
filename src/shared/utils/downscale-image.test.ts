import { afterEach, describe, expect, it, vi } from 'vitest';
import { downscaleImage, fitWithin } from './downscale-image';

describe('fitWithin', () => {
  it('achica al lado mayor y conserva la proporción', () => {
    expect(fitWithin(5152, 3864, 2576)).toEqual({ width: 2576, height: 1932 });
    expect(fitWithin(3000, 6000, 2576)).toEqual({ width: 1288, height: 2576 });
  });

  it('no agranda una imagen chica ni devuelve una medida en cero', () => {
    expect(fitWithin(800, 600, 2576)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(100000, 1, 2576)).toEqual({ width: 2576, height: 1 });
  });
});

describe('downscaleImage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('devuelve el mismo archivo si es un PDF o si la imagen no se puede abrir', async () => {
    const pdf = new File(['%PDF-'], 'f.pdf', { type: 'application/pdf' });
    expect(await downscaleImage(pdf)).toBe(pdf);
    // En node no existe createImageBitmap: es el mismo camino que una imagen ilegible.
    const photo = new File(['x'], 'f.jpg', { type: 'image/jpeg' });
    expect(await downscaleImage(photo)).toBe(photo);
  });

  it('una foto sin tipo informado se abre como imagen según su extensión', async () => {
    const open = vi.fn<(image: File) => Promise<ImageBitmap>>(async () => {
      throw new Error('ilegible');
    });
    vi.stubGlobal('createImageBitmap', open);
    const photo = new File(['x'], 'foto.JPG');
    expect(await downscaleImage(photo)).toBe(photo);
    expect(open.mock.calls[0]?.[0].type).toBe('image/jpeg');
    await downscaleImage(new File(['x'], 'factura.pdf'));
    expect(open).toHaveBeenCalledTimes(1);
  });
});
