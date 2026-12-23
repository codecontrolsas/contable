import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn().mockResolvedValue('c1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn().mockResolvedValue('u1') }));
const checkPermission = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));

const db = vi.hoisted(() => ({ bankAccount: { findFirst: vi.fn() } }));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));

const storage = vi.hoisted(() => ({ uploadFile: vi.fn(), readS3File: vi.fn(), readLocalFile: vi.fn() }));
vi.mock('@/shared/lib/storage', () => storage);
vi.mock('@/shared/config/storage.config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/config/storage.config')>()),
  isS3Provider: () => true,
}));

const loadDocumentAiSettings = vi.hoisted(() => vi.fn());
const readStatementPage = vi.hoisted(() => vi.fn());
const countDocumentPages = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/document-ai', async () => {
  const errors = await import('@/shared/lib/document-ai/errors');
  const config = await import('@/shared/lib/document-ai/config');
  return {
    ...errors,
    resolveDocumentAiConfig: config.resolveDocumentAiConfig,
    MAX_DOCUMENT_BYTES: 10 * 1024 * 1024,
    MAX_STATEMENT_PAGES: 8,
    loadDocumentAiSettings,
    readStatementPage,
    countDocumentPages,
  };
});
const detectFileKind = vi.hoisted(() => vi.fn(() => 'pdf'));
vi.mock('@/shared/lib/document-ai/prepare-file.server', () => ({ detectFileKind }));

const buildStatementReview = vi.hoisted(() => vi.fn());
vi.mock('./review.server', () => ({ buildStatementReview }));
const applyStatementForCompany = vi.hoisted(() => vi.fn());
vi.mock('./apply.server', () => ({ applyStatementForCompany }));

const { DocumentAiError } = await import('@/shared/lib/document-ai/errors');
const { startStatementReading, readStatementPageAction, getStatementReview, applyStatement } = await import(
  './actions.server'
);

const FOLDER = 'acme-sa/comercial/resumenes-bancarios/123-456-7';
const KEY = `${FOLDER}/resumen-1766400000000-ab12cd.pdf`;
const CLAUDE = { provider: 'anthropic', model: 'claude-haiku-5-5', keys: { anthropic: 'sk-secreta', minimax: null, xai: null, deepseek: null } };

const form = () => {
  const data = new FormData();
  data.set('bankAccountId', 'b1');
  data.set('file', new File(['%PDF-1.7 contenido'], 'Resumen Noviembre.pdf', { type: 'application/pdf' }));
  return data;
};

const page = {
  page: 2,
  header: {
    bankName: null,
    accountNumber: null,
    cbu: null,
    periodFrom: null,
    periodTo: null,
    openingBalance: null,
    closingBalance: null,
  },
  rows: [
    {
      page: 2,
      line: 0,
      dateText: '05/11/2026',
      description: 'COMISION MANT CUENTA',
      reference: null,
      amount: -8500,
      balance: null,
      counterpartyTaxId: null,
      checkNumber: null,
      kind: 'FEE',
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  db.bankAccount.findFirst.mockResolvedValue({ id: 'b1', accountNumber: '123-456/7', company: { name: 'Acme SA' } });
  loadDocumentAiSettings.mockResolvedValue(CLAUDE);
  countDocumentPages.mockResolvedValue(3);
  storage.uploadFile.mockResolvedValue({ key: KEY, url: `/api/storage/${KEY}`, filename: 'resumen.pdf' });
  storage.readS3File.mockResolvedValue(Buffer.from('%PDF-1.7 contenido'));
});

describe('startStatementReading', () => {
  it('sube el archivo en la carpeta de resúmenes de la cuenta y devuelve las hojas', async () => {
    const result = await startStatementReading(form());
    expect(result).toEqual({ ok: true, data: { uploadKey: KEY, pages: 3, fileName: 'Resumen Noviembre.pdf' } });
    expect(storage.uploadFile).toHaveBeenCalledWith(expect.any(Buffer), 'resumen.pdf', {
      folder: FOLDER,
      contentType: 'application/pdf',
    });
    expect(db.bankAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'b1', companyId: 'c1', status: 'ACTIVE' } })
    );
  });

  it('más de 8 hojas: mensaje con la cantidad', async () => {
    countDocumentPages.mockResolvedValue(9);
    expect(await startStatementReading(form())).toEqual({
      ok: false,
      error: 'El resumen tiene 9 hojas; el máximo es 8.',
    });
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('foto con un modelo que no lee imágenes: corta antes de subir', async () => {
    loadDocumentAiSettings.mockResolvedValue({
      provider: 'deepseek',
      model: 'deepseek-v4-pro',
      keys: { anthropic: null, minimax: null, xai: null, deepseek: 'sk-x' },
    });
    detectFileKind.mockReturnValueOnce('image/png');
    expect(await startStatementReading(form())).toEqual({
      ok: false,
      error: new DocumentAiError('MODEL_NO_IMAGES').message,
    });
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(countDocumentPages).not.toHaveBeenCalled();
  });

  it('sin configuración de IA: no sube', async () => {
    loadDocumentAiSettings.mockResolvedValue(null);
    expect(await startStatementReading(form())).toEqual({
      ok: false,
      error: 'La lectura con IA no está configurada para esta empresa.',
    });
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(countDocumentPages).not.toHaveBeenCalled();
  });

  it('cuenta de otra empresa o inactiva: no sube', async () => {
    db.bankAccount.findFirst.mockResolvedValue(null);
    const result = await startStatementReading(form());
    expect(result.ok).toBe(false);
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
});

describe('readStatementPageAction', () => {
  const input = { bankAccountId: 'b1', uploadKey: KEY, pageIndex: 1, totalPages: 3 };

  it('clave de archivo de otra empresa: no lee', async () => {
    for (const uploadKey of [
      'otra-sa/comercial/resumenes-bancarios/123-456-7/resumen-1766400000000-ab12cd.pdf',
      `${FOLDER}/../../../otra-sa/comercial/resumenes-bancarios/1/resumen-1766400000000-ab12cd.pdf`,
      `${FOLDER}/factura-1766400000000-ab12cd.pdf`,
    ]) {
      const result = await readStatementPageAction({ ...input, uploadKey });
      expect(result).toMatchObject({ ok: false, alternative: null });
    }
    expect(storage.readS3File).not.toHaveBeenCalled();
    expect(storage.readLocalFile).not.toHaveBeenCalled();
    expect(readStatementPage).not.toHaveBeenCalled();
  });

  it('falla de una hoja ofrece alternativa y no la usa', async () => {
    loadDocumentAiSettings.mockResolvedValue({ provider: 'minimax', model: 'MiniMax-M4', keys: { anthropic: 'sk-a', minimax: 'mk', xai: null, deepseek: null } });
    readStatementPage.mockRejectedValue(new DocumentAiError('SCANNED_PDF'));
    const result = await readStatementPageAction(input);
    expect(result).toEqual({
      ok: false,
      error: new DocumentAiError('SCANNED_PDF').message,
      alternative: { id: 'anthropic', label: 'Claude' },
    });
    expect(readStatementPage).toHaveBeenCalledTimes(1);
    expect(readStatementPage.mock.calls[0][2]).toMatchObject({ provider: 'minimax' });
  });

  it('la alternativa autorizada se usa solo cuando viene en el pedido', async () => {
    loadDocumentAiSettings.mockResolvedValue({ provider: 'minimax', model: 'MiniMax-M4', keys: { anthropic: 'sk-a', minimax: 'mk', xai: null, deepseek: null } });
    readStatementPage.mockResolvedValue(page);
    await readStatementPageAction({ ...input, alternative: 'anthropic' });
    expect(readStatementPage.mock.calls[0][2]).toMatchObject({ provider: 'anthropic' });
  });

  it('hoja leída devuelve sus renglones', async () => {
    readStatementPage.mockResolvedValue(page);
    const result = await readStatementPageAction(input);
    expect(result).toEqual({ ok: true, data: page });
    expect(storage.readS3File).toHaveBeenCalledWith(KEY);
    expect(readStatementPage).toHaveBeenCalledWith(
      Buffer.from('%PDF-1.7 contenido'),
      { index: 1, total: 3 },
      { provider: 'anthropic', model: 'claude-haiku-5-5', apiKey: 'sk-secreta' }
    );
    expect(JSON.stringify(Object.values(log).flatMap((fn) => fn.mock.calls))).not.toContain('sk-secreta');
  });

  it('archivo que ya no está en el storage: avisa sin leer', async () => {
    storage.readS3File.mockResolvedValue(null);
    const result = await readStatementPageAction(input);
    expect(result).toMatchObject({ ok: false, alternative: null });
    expect(readStatementPage).not.toHaveBeenCalled();
  });
});

describe('permisos', () => {
  it('cada acción verifica el permiso', async () => {
    buildStatementReview.mockResolvedValue({ rows: [] });
    applyStatementForCompany.mockResolvedValue({ statementId: 's1' });
    const calls = () => checkPermission.mock.calls.map(([module, action]) => `${module}:${action}`);
    const MODULE = 'commercial.treasury.bank-accounts';

    await startStatementReading(form());
    expect(calls()).toEqual([`${MODULE}:create`]);

    checkPermission.mockClear();
    await readStatementPageAction({ bankAccountId: 'b1', uploadKey: KEY, pageIndex: 0, totalPages: 1 });
    expect(calls()).toEqual([`${MODULE}:create`]);

    checkPermission.mockClear();
    await getStatementReview({ bankAccountId: 'b1', pages: [] });
    expect(calls()).toEqual([`${MODULE}:create`]);

    checkPermission.mockClear();
    await applyStatement({
      bankAccountId: 'b1',
      uploadKey: KEY,
      fileName: 'r.pdf',
      header: { periodFrom: null, periodTo: null, openingBalance: null, closingBalance: null },
      balanceConfirmed: false,
      rows: [],
    });
    expect(calls()).toEqual([`${MODULE}:create`, `${MODULE}:update`]);
  });

  it('sin permiso no se ejecuta nada', async () => {
    checkPermission.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(startStatementReading(form())).rejects.toThrow('NEXT_REDIRECT');
    await expect(applyStatement({} as never)).rejects.toThrow('NEXT_REDIRECT');
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(applyStatementForCompany).not.toHaveBeenCalled();
  });
});
