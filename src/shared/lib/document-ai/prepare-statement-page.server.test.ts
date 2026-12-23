import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { countDocumentPages, prepareStatementPage } =
  await import('./prepare-statement-page.server');

const fixture = (name: string) => readFileSync(resolve(__dirname, '__fixtures__', name));
const twoPages = fixture('resumen-dos-hojas.pdf');
const png = fixture('factura.png');

const cfg = (provider: 'anthropic' | 'minimax' | 'xai' | 'deepseek') => ({
  provider,
  model: {
    anthropic: 'claude-opus-5-5',
    minimax: 'MiniMax-M4',
    xai: 'grok-4.7',
    deepseek: 'deepseek-flash',
  }[provider],
});

describe('countDocumentPages', () => {
  it('cuenta hojas de un PDF', async () => {
    expect(await countDocumentPages(twoPages)).toBe(2);
    expect(await countDocumentPages(fixture('factura-texto.pdf'))).toBe(1);
  });

  it('una imagen es una hoja', async () => {
    expect(await countDocumentPages(png)).toBe(1);
  });

  it('rechaza lo que no es PDF ni imagen y los PDF dañados', async () => {
    await expect(countDocumentPages(Buffer.from('nada'))).rejects.toMatchObject({
      code: 'UNSUPPORTED_FILE',
    });
    await expect(countDocumentPages(fixture('factura-con-clave.pdf'))).rejects.toMatchObject({
      code: 'UNREADABLE_PDF',
    });
  });
});

describe('prepareStatementPage', () => {
  it('MiniMax recibe solo el texto de la hoja pedida', async () => {
    const first = await prepareStatementPage(twoPages, cfg('minimax'), 0);
    const second = await prepareStatementPage(twoPages, cfg('minimax'), 1);
    expect(first).toMatchObject({ kind: 'text', text: expect.stringContaining('HOJA UNO') });
    expect(first.kind === 'text' && first.text).not.toContain('HOJA DOS');
    expect(second.kind === 'text' && second.text).toContain('HOJA DOS');
    expect(second.kind === 'text' && second.text).not.toContain('HOJA UNO');
  });

  it('Grok y DeepSeek también reciben solo el texto de la hoja pedida', async () => {
    for (const p of ['xai', 'deepseek'] as const) {
      const second = await prepareStatementPage(twoPages, cfg(p), 1);
      expect(second.kind === 'text' && second.text).toContain('HOJA DOS');
      expect(second.kind === 'text' && second.text).not.toContain('HOJA UNO');
    }
  });

  it('Claude recibe el PDF completo', async () => {
    expect(await prepareStatementPage(twoPages, cfg('anthropic'), 1)).toEqual({
      kind: 'pdf',
      base64: twoPages.toString('base64'),
    });
  });

  it('una imagen va en base64 con ambos proveedores', async () => {
    for (const p of ['anthropic', 'minimax'] as const) {
      expect(await prepareStatementPage(png, cfg(p), 0)).toEqual({
        kind: 'image',
        mediaType: 'image/png',
        base64: png.toString('base64'),
      });
    }
  });

  it('MiniMax con un PDF escaneado avisa; con una hoja que no existe, no se puede leer', async () => {
    await expect(
      prepareStatementPage(fixture('factura-escaneada.pdf'), cfg('minimax'), 0)
    ).rejects.toMatchObject({
      code: 'SCANNED_PDF',
    });
    await expect(prepareStatementPage(twoPages, cfg('minimax'), 5)).rejects.toMatchObject({
      code: 'NOT_READABLE',
    });
  });
});
