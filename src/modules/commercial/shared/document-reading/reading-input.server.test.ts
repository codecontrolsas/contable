import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('@/shared/lib/document-ai', async () => {
  const errors = await import('@/shared/lib/document-ai/errors');
  return { ...errors, MAX_DOCUMENT_BYTES: 10 * 1024 * 1024 };
});

const { offerAlternative, parseAlternative, readUploadedFile } = await import('./reading-input.server');

const configs: Record<string, { provider: string; model: string; apiKey: string } | null> = {
  default: { provider: 'minimax', model: 'MiniMax-M4', apiKey: 'k' },
  anthropic: { provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'k' },
  'anthropic-backup': { provider: 'anthropic', model: 'claude-opus-4-8', apiKey: 'k' },
};

const resolve = vi.fn();
beforeEach(() => {
  resolve.mockImplementation((alternative?: string) => configs[alternative ?? 'default']);
});

describe('offerAlternative', () => {
  it('SCANNED_PDF con MiniMax y clave de Claude ofrece Claude', () => {
    expect(offerAlternative('SCANNED_PDF', undefined, resolve)).toEqual({ id: 'anthropic', label: 'Claude' });
  });

  it('MODEL_NO_IMAGES ofrece Claude desde cualquier proveedor que no sea Claude', () => {
    for (const provider of ['minimax', 'xai', 'deepseek']) {
      resolve.mockImplementation((alternative?: string) =>
        alternative ? configs[alternative] : { provider, model: 'x', apiKey: 'k' }
      );
      expect(offerAlternative('MODEL_NO_IMAGES', undefined, resolve)).toEqual({ id: 'anthropic', label: 'Claude' });
    }
  });

  it('MODEL_NO_IMAGES con Claude ya en uso no ofrece nada', () => {
    resolve.mockImplementation((alternative?: string) => configs[alternative ?? 'anthropic']);
    expect(offerAlternative('MODEL_NO_IMAGES', undefined, resolve)).toBeNull();
  });

  it('sin clave de Claude no ofrece nada', () => {
    resolve.mockImplementation((alternative?: string) => (alternative ? null : configs.default));
    expect(offerAlternative('SCANNED_PDF', undefined, resolve)).toBeNull();
  });

  it('REFUSED con Claude ofrece el respaldo, y con el respaldo ya en uso no ofrece nada', () => {
    resolve.mockImplementation((alternative?: string) => configs[alternative ?? 'anthropic']);
    expect(offerAlternative('REFUSED', undefined, resolve)).toEqual({ id: 'anthropic-backup', label: 'Claude Opus 4.8' });
    expect(offerAlternative('REFUSED', 'anthropic-backup', resolve)).toBeNull();
  });

  it('sin configuración propia no ofrece nada', () => {
    resolve.mockReturnValue(null);
    expect(offerAlternative('SCANNED_PDF', undefined, resolve)).toBeNull();
  });
});

describe('parseAlternative / readUploadedFile', () => {
  it('sin alternativa devuelve undefined y rechaza valores desconocidos', () => {
    const data = new FormData();
    expect(parseAlternative(data)).toBeUndefined();
    data.set('alternative', 'anthropic-backup');
    expect(parseAlternative(data)).toBe('anthropic-backup');
    data.set('alternative', 'minimax');
    expect(() => parseAlternative(data)).toThrow('La opción de lectura no es válida');
  });

  it('exige un archivo no vacío', () => {
    const data = new FormData();
    expect(() => readUploadedFile(data)).toThrow('No se recibió ningún archivo');
    data.set('file', new File([], 'x.pdf'));
    expect(() => readUploadedFile(data)).toThrow('El archivo está vacío');
  });
});
