import { readFileSync } from 'fs';
import { resolve } from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const checkPermission = vi.fn();
const readInvoice = vi.fn();
const getDocumentAiConfig = vi.fn();
const uploadFile = vi.fn();
const deleteFile = vi.fn();
const findCompany = vi.fn();
const findPointOfSale = vi.fn();
const findFirstInvoice = vi.fn();
const updateManyInvoices = vi.fn();
const getActiveCompanyId = vi.fn();
const revalidatePath = vi.fn();
const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };

vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/shared/lib/storage', () => ({ uploadFile, deleteFile }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    company: { findUnique: findCompany },
    salesPointOfSale: { findFirst: findPointOfSale },
    salesInvoice: { findFirst: findFirstInvoice, updateMany: updateManyInvoices },
  },
}));
vi.mock('@/shared/lib/document-ai', async () => {
  const errors = await import('@/shared/lib/document-ai/errors');
  return { ...errors, MAX_DOCUMENT_BYTES: 10 * 1024 * 1024,
    readInvoice,
    // La configuración guardada de la empresa se simula con un valor opaco; la resolución la da getDocumentAiConfig.
    loadDocumentAiSettings: vi.fn(async () => ({ stored: true })),
    resolveDocumentAiConfig: (_settings: unknown, alternative?: string) => getDocumentAiConfig(alternative),
  };
});

const { readSalesInvoiceFile, attachSalesInvoiceFile } = await import('./reading-actions.server');
const { DocumentAiError, DOCUMENT_AI_MESSAGES } = await import('@/shared/lib/document-ai/errors');

const fixture = (name: string) => readFileSync(resolve(__dirname, '../../../../../../../shared/lib/document-ai/__fixtures__', name));
const png = fixture('factura.png');
const pdf = fixture('factura-texto.pdf');

const configs: Record<string, { provider: string; model: string; apiKey: string } | null> = {
  default: { provider: 'minimax', model: 'MiniMax-M4', apiKey: 'k' },
  anthropic: { provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'k' },
  'anthropic-backup': { provider: 'anthropic', model: 'claude-opus-4-8', apiKey: 'k' },
};

function form(content: Buffer | string, extra: Record<string, string> = {}, type = 'application/pdf') {
  const data = new FormData();
  data.set('file', new File([new Uint8Array(Buffer.from(content))], 'factura.pdf', { type }));
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return data;
}

const reading = {
  voucherType: 'FACTURA_A',
  pointOfSale: '00003',
  number: '00000123',
  issuer: { name: 'Mi Empresa SA', taxId: '30700000001', taxCondition: null },
  total: 100,
  doubtful: [],
  lines: [],
};

const SECRET = 'DATO-LEIDO-SECRETO';
function prismaLikeError() {
  return Object.assign(new Error(SECRET), {
    name: 'PrismaClientKnownRequestError',
    code: 'P2002',
    meta: { query: SECRET },
  });
}
function loggedText() {
  return JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
}

beforeEach(() => {
  vi.clearAllMocks();
  checkPermission.mockResolvedValue(undefined);
  getActiveCompanyId.mockResolvedValue('company-1');
  getDocumentAiConfig.mockImplementation((alternative?: string) => configs[alternative ?? 'default']);
  readInvoice.mockResolvedValue(reading);
  findCompany.mockResolvedValue({ taxId: '30700000001' });
  findPointOfSale.mockResolvedValue({ id: 'pos-3' });
  uploadFile.mockResolvedValue({ key: 'k/factura.pdf', url: 'http://s/k', filename: 'factura.pdf' });
  deleteFile.mockResolvedValue(undefined);
  findFirstInvoice.mockImplementation(async (args: { where: { number?: number; id?: string } }) =>
    args.where.number !== undefined
      ? null
      : { id: 'inv-1', fullNumber: '0003-00000123', documentKey: null, company: { name: 'Mi Empresa' } }
  );
  updateManyInvoices.mockResolvedValue({ count: 1 });
});

describe('readSalesInvoiceFile', () => {
  it('sin permiso no llama al lector', async () => {
    checkPermission.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(readSalesInvoiceFile(form(pdf))).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.invoices', 'create', { redirect: true });
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('devuelve la lectura con el CUIT de la empresa activa y sin duplicado', async () => {
    const result = await readSalesInvoiceFile(form(pdf));
    expect(result).toEqual({ ok: true, data: { reading, companyTaxId: '30700000001', duplicate: null } });
    expect(findCompany).toHaveBeenCalledWith({ where: { id: 'company-1' }, select: { taxId: true } });
  });

  it('con punto de venta 00003 y factura existente en el POS 3 devuelve el duplicado', async () => {
    findFirstInvoice.mockResolvedValue({ id: 'dup-1', fullNumber: '0003-00000123' });
    const result = await readSalesInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: true, data: { duplicate: { id: 'dup-1', fullNumber: '0003-00000123' } } });
    expect(findPointOfSale).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'company-1', number: 3, isActive: true } })
    );
    expect(findFirstInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'company-1', pointOfSaleId: 'pos-3', voucherType: 'FACTURA_A', number: 123 },
      })
    );
  });

  it('sin punto de venta activo con ese número no hay duplicado', async () => {
    findPointOfSale.mockResolvedValue(null);
    const result = await readSalesInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: true, data: { duplicate: null } });
    expect(findFirstInvoice).not.toHaveBeenCalled();
  });

  it('sin tipo, punto de venta o número leído no busca duplicados', async () => {
    for (const patch of [{ voucherType: null }, { pointOfSale: null }, { number: null }]) {
      readInvoice.mockResolvedValue({ ...reading, ...patch });
      const result = await readSalesInvoiceFile(form(pdf));
      expect(result).toMatchObject({ ok: true, data: { duplicate: null } });
    }
    expect(findPointOfSale).not.toHaveBeenCalled();
    expect(findFirstInvoice).not.toHaveBeenCalled();
  });

  it('si falla la búsqueda de duplicados conserva la lectura', async () => {
    findPointOfSale.mockRejectedValue(prismaLikeError());
    const result = await readSalesInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: true, data: { reading, duplicate: null } });
    expect(logger.error).toHaveBeenCalled();
    expect(loggedText()).not.toContain(SECRET);
  });

  it('rechaza una alternativa desconocida, sin leer', async () => {
    for (const value of ['', 'minimax', 'ANTHROPIC']) {
      expect(await readSalesInvoiceFile(form(pdf, { alternative: value }))).toMatchObject({ ok: false, alternative: null });
    }
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('rechaza archivos vacíos', async () => {
    expect(await readSalesInvoiceFile(form(''))).toMatchObject({ ok: false, error: 'El archivo está vacío' });
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('pasa la alternativa autorizada al lector', async () => {
    await readSalesInvoiceFile(form(pdf, { alternative: 'anthropic' }));
    expect(readInvoice).toHaveBeenCalledWith(expect.any(Buffer), configs.anthropic);
  });

  it('REFUSED ofrece el modelo de respaldo y lee una sola vez', async () => {
    readInvoice.mockRejectedValue(new DocumentAiError('REFUSED'));
    const result = await readSalesInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: false, alternative: { id: 'anthropic-backup', label: 'Claude Opus 4.8' } });
    expect(readInvoice).toHaveBeenCalledTimes(1);
  });

  it('un error inesperado devuelve el mensaje de PROVIDER_ERROR, no el original', async () => {
    readInvoice.mockRejectedValue(new Error('secreto interno'));
    expect(await readSalesInvoiceFile(form(pdf))).toEqual({
      ok: false,
      error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR,
      alternative: null,
    });
  });

  it('si falla la base al buscar la empresa no lee', async () => {
    findCompany.mockRejectedValue(prismaLikeError());
    const result = await readSalesInvoiceFile(form(pdf));
    expect(result).toEqual({ ok: false, error: 'No se pudo preparar la lectura. Probá de nuevo.', alternative: null });
    expect(readInvoice).not.toHaveBeenCalled();
    expect(loggedText()).not.toContain(SECRET);
  });

  it('no registra datos leídos ni del cliente', async () => {
    await readSalesInvoiceFile(form(pdf, { alternative: 'anthropic' }));
    const logged = loggedText();
    expect(logged).not.toContain('factura.pdf');
    expect(logged).not.toContain('Mi Empresa SA');
    expect(logged).toContain('user-1');
    expect(logged).toContain('anthropic');
  });
});

describe('attachSalesInvoiceFile', () => {
  it('sin permiso no sube nada', async () => {
    checkPermission.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(attachSalesInvoiceFile('inv-1', form(pdf))).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.invoices', 'create', { redirect: true });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('una factura de otra empresa o confirmada devuelve error y no sube', async () => {
    findFirstInvoice.mockResolvedValue(null);
    const result = await attachSalesInvoiceFile('inv-ajena', form(pdf));
    expect(result.ok).toBe(false);
    expect(findFirstInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'inv-ajena', companyId: 'company-1', status: 'DRAFT' } })
    );
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('no pisa una factura que ya tiene adjunto', async () => {
    findFirstInvoice.mockResolvedValue({ id: 'inv-1', fullNumber: 'x', documentKey: 'viejo', company: { name: 'E' } });
    expect((await attachSalesInvoiceFile('inv-1', form(pdf))).ok).toBe(false);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('un archivo disfrazado de PDF se rechaza por su contenido', async () => {
    const result = await attachSalesInvoiceFile('inv-1', form('MZ ejecutable disfrazado'));
    expect(result).toEqual({ ok: false, error: DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('sube con el tipo detectado en la carpeta de facturas de venta y revalida', async () => {
    const data = new FormData();
    data.set('file', new File([png], '../../evil.exe', { type: 'application/pdf' }));
    expect(await attachSalesInvoiceFile('inv-1', data)).toEqual({ ok: true, data: null });
    expect(uploadFile).toHaveBeenCalledWith(expect.any(Buffer), 'factura.png', {
      folder: 'mi-empresa/comercial/facturas-venta/0003-00000123',
      contentType: 'image/png',
    });
    expect(updateManyInvoices).toHaveBeenCalledWith({
      where: { id: 'inv-1', companyId: 'company-1', status: 'DRAFT', documentKey: null },
      data: { documentUrl: 'http://s/k', documentKey: 'k/factura.pdf' },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard/commercial/invoices');
  });

  it('si falla la base borra el archivo subido y no registra claves ni errores crudos', async () => {
    updateManyInvoices.mockRejectedValue(prismaLikeError());
    deleteFile.mockRejectedValue(prismaLikeError());
    const result = await attachSalesInvoiceFile('inv-1', form(pdf));
    expect(result).toEqual({ ok: false, error: 'No se pudo adjuntar el archivo' });
    expect(deleteFile).toHaveBeenCalledWith('k/factura.pdf');
    const logged = loggedText();
    expect(logged).not.toContain('k/factura.pdf');
    expect(logged).not.toContain(SECRET);
    expect(logged).toContain('inv-1');
  });

  it('si la factura cambió (0 filas) borra el archivo subido', async () => {
    updateManyInvoices.mockResolvedValue({ count: 0 });
    expect((await attachSalesInvoiceFile('inv-1', form(pdf))).ok).toBe(false);
    expect(deleteFile).toHaveBeenCalledWith('k/factura.pdf');
  });
});
