import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { prepareFile } = await import('./prepare-file.server');
const { MAX_DOCUMENT_BYTES } = await import('./limits');
const { DocumentAiError } = await import('./errors');

const fixture = (name: string) => readFileSync(resolve(__dirname, '__fixtures__', name));
const textPdf = fixture('factura-texto.pdf');
const scannedPdf = fixture('factura-escaneada.pdf');
const lockedPdf = fixture('factura-con-clave.pdf');
const png = fixture('factura.png');

describe('prepareFile', () => {
  it('Claude recibe el PDF y MiniMax el texto', async () => {
    expect((await prepareFile(textPdf, 'anthropic')).kind).toBe('pdf');
    expect(await prepareFile(textPdf, 'minimax')).toMatchObject({ kind: 'text', text: expect.stringContaining('FACTURA') });
  });

  it('el base64 del PDF conserva los bytes originales', async () => {
    const result = await prepareFile(textPdf, 'anthropic');
    expect(result).toEqual({ kind: 'pdf', base64: textPdf.toString('base64') });
  });

  it('no modifica el buffer recibido', async () => {
    const copy = Buffer.from(textPdf);
    await prepareFile(copy, 'minimax');
    expect(copy.equals(textPdf)).toBe(true);
  });

  it('PDF escaneado: Claude lo acepta, MiniMax avisa', async () => {
    expect((await prepareFile(scannedPdf, 'anthropic')).kind).toBe('pdf');
    await expect(prepareFile(scannedPdf, 'minimax')).rejects.toMatchObject({ code: 'SCANNED_PDF' });
  });

  it.each(['anthropic', 'minimax'] as const)('PDF con contraseña da un error claro (%s)', async (p) => {
    await expect(prepareFile(lockedPdf, p)).rejects.toMatchObject({ code: 'UNREADABLE_PDF' });
  });

  it.each(['anthropic', 'minimax'] as const)('PDF dañado da un error claro (%s)', async (p) => {
    const broken = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('basura sin estructura')]);
    await expect(prepareFile(broken, p)).rejects.toMatchObject({ code: 'UNREADABLE_PDF' });
  });

  it('las imágenes van en base64 con el tipo detectado por los bytes', async () => {
    for (const p of ['anthropic', 'minimax'] as const) {
      expect(await prepareFile(png, p)).toEqual({ kind: 'image', mediaType: 'image/png', base64: png.toString('base64') });
    }
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2]);
    expect(await prepareFile(jpeg, 'anthropic')).toMatchObject({ kind: 'image', mediaType: 'image/jpeg' });
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
    expect(await prepareFile(webp, 'minimax')).toMatchObject({ kind: 'image', mediaType: 'image/webp' });
  });

  it('no confía en la extensión', async () => {
    await expect(prepareFile(Buffer.from('MZ no es un pdf'), 'anthropic')).rejects.toMatchObject({
      code: 'UNSUPPORTED_FILE',
    });
    await expect(prepareFile(Buffer.alloc(0), 'anthropic')).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE' });
  });

  it('acepta hasta 10 MB y rechaza un byte más', async () => {
    const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const atLimit = Buffer.concat([header, Buffer.alloc(MAX_DOCUMENT_BYTES - header.length)]);
    expect(atLimit.length).toBe(10 * 1024 * 1024);
    expect((await prepareFile(atLimit, 'minimax')).kind).toBe('image');
    const over = Buffer.concat([atLimit, Buffer.alloc(1)]);
    await expect(prepareFile(over, 'anthropic')).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
  });

  it('Claude no recibe imágenes de más de 10 MB en base64: avisa antes de enviarlas', async () => {
    const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    // 7.864.320 bytes dan exactamente 10 MB (10.485.760) en base64.
    const atLimit = Buffer.concat([header, Buffer.alloc(7_864_320 - header.length)]);
    expect(atLimit.toString('base64').length).toBe(10 * 1024 * 1024);
    expect((await prepareFile(atLimit, 'anthropic')).kind).toBe('image');

    const over = Buffer.concat([atLimit, Buffer.alloc(1)]);
    const error = await prepareFile(over, 'anthropic').catch((e) => e);
    expect(error).toBeInstanceOf(DocumentAiError);
    expect(error).toMatchObject({
      code: 'IMAGE_TOO_LARGE',
      message: 'La imagen es muy pesada para leerla. Probá con una foto de menor resolución o un PDF.',
    });
    // MiniMax no tiene ese límite: la misma imagen se le envía.
    expect((await prepareFile(over, 'minimax')).kind).toBe('image');
  });

  it('los errores son UserFacingError con el mensaje del código', async () => {
    const err = await prepareFile(Buffer.from('x'), 'anthropic').catch((e) => e);
    expect(err).toBeInstanceOf(DocumentAiError);
    expect(err.message).toBe('Subí un PDF o una foto (JPG, PNG o WEBP).');
  });
});
