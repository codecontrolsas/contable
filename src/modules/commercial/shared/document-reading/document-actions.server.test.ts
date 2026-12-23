import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn().mockResolvedValue('c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn().mockResolvedValue('u1') }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { company: { findUnique: vi.fn().mockResolvedValue({ taxId: '30111111118' }) } },
}));
vi.mock('@/shared/lib/storage', () => ({ uploadFile: vi.fn(), deleteFile: vi.fn() }));

const loadDocumentAiSettings = vi.hoisted(() => vi.fn());
const readInvoice = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/document-ai', async () => {
  const errors = await import('@/shared/lib/document-ai/errors');
  const config = await import('@/shared/lib/document-ai/config');
  return {
    ...errors,
    resolveDocumentAiConfig: config.resolveDocumentAiConfig,
    MAX_DOCUMENT_BYTES: 10 * 1024 * 1024,
    loadDocumentAiSettings,
    readInvoice,
  };
});
vi.mock('@/shared/lib/document-ai/prepare-file.server', () => ({ detectFileKind: vi.fn() }));

const { readDocumentFile } = await import('./document-actions.server');

const parts = { noun: 'factura de compra', findDuplicate: vi.fn().mockResolvedValue(null) };
const form = () => {
  const data = new FormData();
  data.set('file', new File(['x'], 'f.pdf'));
  return data;
};
const reading = { number: '1' };

beforeEach(() => {
  loadDocumentAiSettings.mockReset();
  readInvoice.mockReset();
  Object.values(log).forEach((fn) => fn.mockReset());
});

describe('readDocumentFile', () => {
  it('sin configuración de la empresa no llama al lector', async () => {
    loadDocumentAiSettings.mockResolvedValue(null);
    const result = await readDocumentFile(form(), parts);
    expect(result).toEqual({ ok: false, error: 'La lectura con IA no está configurada para esta empresa.', alternative: null });
    expect(readInvoice).not.toHaveBeenCalled();
    expect(loadDocumentAiSettings).toHaveBeenCalledWith('c1');
  });

  it('proveedor activo sin clave tampoco llama al lector', async () => {
    loadDocumentAiSettings.mockResolvedValue({ provider: 'minimax', model: 'MiniMax-M4', keys: { anthropic: 'k', minimax: null, xai: null, deepseek: null } });
    const result = await readDocumentFile(form(), parts);
    expect(result).toMatchObject({ ok: false, alternative: null });
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('con configuración lee con la config resuelta y no registra la clave', async () => {
    loadDocumentAiSettings.mockResolvedValue({ provider: 'anthropic', model: 'claude-haiku-5-5', keys: { anthropic: 'sk-secreta', minimax: null, xai: null, deepseek: null } });
    readInvoice.mockResolvedValue(reading);
    const result = await readDocumentFile(form(), parts);
    expect(result).toMatchObject({ ok: true, data: { reading, companyTaxId: '30111111118' } });
    expect(readInvoice.mock.calls[0][1]).toEqual({ provider: 'anthropic', model: 'claude-haiku-5-5', apiKey: 'sk-secreta' });
    expect(JSON.stringify(Object.values(log).flatMap((fn) => fn.mock.calls))).not.toContain('sk-secreta');
  });

  it('la alternativa autorizada usa la clave de Claude con el modelo de respaldo', async () => {
    loadDocumentAiSettings.mockResolvedValue({ provider: 'minimax', model: 'MiniMax-M4', keys: { anthropic: 'sk-a', minimax: 'mk', xai: null, deepseek: null } });
    readInvoice.mockResolvedValue(reading);
    const data = form();
    data.set('alternative', 'anthropic-backup');
    await readDocumentFile(data, parts);
    expect(readInvoice.mock.calls[0][1]).toMatchObject({ provider: 'anthropic', model: 'claude-opus-4-8' });
  });
});
