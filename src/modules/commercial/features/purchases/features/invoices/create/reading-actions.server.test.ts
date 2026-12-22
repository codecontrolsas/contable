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
const findManyInvoices = vi.fn();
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
    purchaseInvoice: { findMany: findManyInvoices, findFirst: findFirstInvoice, updateMany: updateManyInvoices },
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

const { readPurchaseInvoiceFile, attachPurchaseInvoiceFile } = await import('./reading-actions.server');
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
  pointOfSale: '0001',
  number: '00000123',
  issuer: { name: 'Proveedor SA', taxId: '30712345678', taxCondition: null },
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
  findManyInvoices.mockResolvedValue([]);
  uploadFile.mockResolvedValue({ key: 'k/factura.pdf', url: 'http://s/k', filename: 'factura.pdf' });
  deleteFile.mockResolvedValue(undefined);
  findFirstInvoice.mockResolvedValue({
    id: 'inv-1', fullNumber: '0001-00000123', documentKey: null, company: { name: 'Mi Empresa' },
  });
  updateManyInvoices.mockResolvedValue({ count: 1 });
});

describe('readPurchaseInvoiceFile', () => {
  it('sin permiso no llama al lector', async () => {
    checkPermission.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(readPurchaseInvoiceFile(form(pdf))).rejects.toThrow('NEXT_REDIRECT');
    expect(checkPermission).toHaveBeenCalledWith('commercial.purchases', 'create', { redirect: true });
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('devuelve la lectura con el CUIT de la empresa activa', async () => {
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toEqual({ ok: true, data: { reading, companyTaxId: '30700000001', duplicate: null } });
    expect(findCompany).toHaveBeenCalledWith({ where: { id: 'company-1' }, select: { taxId: true } });
  });

  it('rechaza una alternativa que no es una de las dos conocidas, sin leer', async () => {
    for (const value of ['', 'minimax', 'ANTHROPIC', 'anthropic ']) {
      const result = await readPurchaseInvoiceFile(form(pdf, { alternative: value }));
      expect(result).toMatchObject({ ok: false, alternative: null });
    }
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('rechaza archivos vacíos o que no son un File', async () => {
    const data = new FormData();
    data.set('file', 'texto');
    expect(await readPurchaseInvoiceFile(data)).toMatchObject({ ok: false });
    expect(await readPurchaseInvoiceFile(form(''))).toMatchObject({ ok: false, error: 'El archivo está vacío' });
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('rechaza archivos de más de 10 MB', async () => {
    const big = new File([new Uint8Array(1)], 'x.pdf');
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    const data = new FormData();
    data.set('file', big);
    expect(await readPurchaseInvoiceFile(data)).toMatchObject({ ok: false, error: DOCUMENT_AI_MESSAGES.FILE_TOO_LARGE });
    expect(readInvoice).not.toHaveBeenCalled();
  });

  it('pasa la alternativa autorizada al lector', async () => {
    await readPurchaseInvoiceFile(form(pdf, { alternative: 'anthropic' }));
    expect(readInvoice).toHaveBeenCalledWith(expect.any(Buffer), configs.anthropic);
  });

  it('SCANNED_PDF ofrece Claude solo si hay clave de Claude', async () => {
    readInvoice.mockRejectedValue(new DocumentAiError('SCANNED_PDF'));
    const offered = await readPurchaseInvoiceFile(form(pdf));
    expect(offered).toMatchObject({ ok: false, alternative: { id: 'anthropic', label: 'Claude' } });
    expect(readInvoice).toHaveBeenCalledTimes(1);

    getDocumentAiConfig.mockImplementation((alternative?: string) => (alternative ? null : configs.default));
    const without = await readPurchaseInvoiceFile(form(pdf));
    expect(without).toMatchObject({ ok: false, alternative: null });
  });

  it('REFUSED ofrece el modelo de respaldo y lee una sola vez', async () => {
    readInvoice.mockRejectedValue(new DocumentAiError('REFUSED'));
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: false, alternative: { id: 'anthropic-backup', label: 'Claude Opus 4.8' } });
    expect(readInvoice).toHaveBeenCalledTimes(1);
  });

  it('REFUSED leyendo con el respaldo no vuelve a ofrecerlo', async () => {
    readInvoice.mockRejectedValue(new DocumentAiError('REFUSED'));
    const result = await readPurchaseInvoiceFile(form(pdf, { alternative: 'anthropic-backup' }));
    expect(result).toMatchObject({ ok: false, alternative: null });
  });

  it('REFUSED con anthropic configurado con claude-opus-4-8 no ofrece el mismo modelo', async () => {
    configs.default = { provider: 'anthropic', model: 'claude-opus-4-8', apiKey: 'k' };
    readInvoice.mockRejectedValue(new DocumentAiError('REFUSED'));
    const result = await readPurchaseInvoiceFile(form(pdf));
    configs.default = { provider: 'minimax', model: 'MiniMax-M4', apiKey: 'k' };
    expect(result).toMatchObject({ ok: false, alternative: null });
  });

  it('un error inesperado devuelve el mensaje de PROVIDER_ERROR, no el original', async () => {
    readInvoice.mockRejectedValue(new Error('secreto interno'));
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toEqual({ ok: false, error: DOCUMENT_AI_MESSAGES.PROVIDER_ERROR, alternative: null });
  });

  it('devuelve el duplicado comparando el CUIT solo por dígitos', async () => {
    findManyInvoices.mockResolvedValue([
      { id: 'otro', fullNumber: '0001-00000123', supplier: { taxId: '30-99999999-9' } },
      { id: 'dup-1', fullNumber: '0001-00000123', supplier: { taxId: '30-71234567-8' } },
    ]);
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: true, data: { duplicate: { id: 'dup-1', fullNumber: '0001-00000123' } } });
    expect(findManyInvoices).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'company-1', voucherType: 'FACTURA_A', fullNumber: '0001-00000123' } })
    );
  });

  it('sin CUIT, tipo o número no busca duplicados', async () => {
    readInvoice.mockResolvedValue({ ...reading, issuer: { ...reading.issuer, taxId: null } });
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: true, data: { duplicate: null } });
    expect(findManyInvoices).not.toHaveBeenCalled();
  });

  it('si falla la búsqueda de duplicados conserva la lectura', async () => {
    findManyInvoices.mockRejectedValue(new Error('db caída'));
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toMatchObject({ ok: true, data: { reading, duplicate: null } });
    expect(logger.error).toHaveBeenCalled();
  });

  it('si falla la base al buscar la empresa no lee y no culpa al servicio de lectura', async () => {
    findCompany.mockRejectedValue(prismaLikeError());
    const result = await readPurchaseInvoiceFile(form(pdf));
    expect(result).toEqual({ ok: false, error: 'No se pudo preparar la lectura. Probá de nuevo.', alternative: null });
    expect(readInvoice).not.toHaveBeenCalled();
    expect(loggedText()).not.toContain(SECRET);
  });

  it('no registra objetos de error crudos en lecturas fallidas ni en la búsqueda de duplicados', async () => {
    readInvoice.mockRejectedValue(prismaLikeError());
    await readPurchaseInvoiceFile(form(pdf));
    readInvoice.mockResolvedValue(reading);
    findManyInvoices.mockRejectedValue(prismaLikeError());
    await readPurchaseInvoiceFile(form(pdf));
    readInvoice.mockRejectedValue(new DocumentAiError('REFUSED'));
    await readPurchaseInvoiceFile(form(pdf));
    const logged = loggedText();
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain('Proveedor SA');
    expect(logged).toContain('P2002');
    expect(logged).toContain('REFUSED');
  });

  it('no registra nombres de archivo ni datos leídos', async () => {
    await readPurchaseInvoiceFile(form(pdf, { alternative: 'anthropic' }));
    const logged = JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    expect(logged).not.toContain('factura.pdf');
    expect(logged).not.toContain('Proveedor SA');
    expect(logged).toContain('user-1');
    expect(logged).toContain('anthropic');
  });
});

describe('attachPurchaseInvoiceFile', () => {
  it('sin permiso no sube nada', async () => {
    checkPermission.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(attachPurchaseInvoiceFile('inv-1', form(pdf))).rejects.toThrow('NEXT_REDIRECT');
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('una factura de otra empresa devuelve error y no sube', async () => {
    findFirstInvoice.mockResolvedValue(null);
    const result = await attachPurchaseInvoiceFile('inv-ajena', form(pdf));
    expect(result.ok).toBe(false);
    expect(findFirstInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'inv-ajena', companyId: 'company-1', status: 'DRAFT' } })
    );
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('no pisa una factura que ya tiene adjunto', async () => {
    findFirstInvoice.mockResolvedValue({ id: 'inv-1', fullNumber: 'x', documentKey: 'viejo', company: { name: 'E' } });
    expect((await attachPurchaseInvoiceFile('inv-1', form(pdf))).ok).toBe(false);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('un archivo disfrazado de PDF se rechaza por su contenido', async () => {
    const result = await attachPurchaseInvoiceFile('inv-1', form('MZ ejecutable disfrazado', {}, 'application/pdf'));
    expect(result).toEqual({ ok: false, error: DOCUMENT_AI_MESSAGES.UNSUPPORTED_FILE });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('sube con el tipo detectado y una extensión segura, ignorando el nombre del cliente', async () => {
    const data = new FormData();
    data.set('file', new File([png], '../../evil.exe', { type: 'application/pdf' }));
    const result = await attachPurchaseInvoiceFile('inv-1', data);
    expect(result).toEqual({ ok: true, data: null });
    expect(uploadFile).toHaveBeenCalledWith(expect.any(Buffer), 'factura.png', {
      folder: 'mi-empresa/comercial/facturas-compra/0001-00000123',
      contentType: 'image/png',
    });
    expect(updateManyInvoices).toHaveBeenCalledWith({
      where: { id: 'inv-1', companyId: 'company-1', status: 'DRAFT', documentKey: null },
      data: { documentUrl: 'http://s/k', documentKey: 'k/factura.pdf' },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard/commercial/purchases');
  });

  it('no registra la key del storage ni errores crudos al adjuntar', async () => {
    await attachPurchaseInvoiceFile('inv-1', form(pdf));
    updateManyInvoices.mockRejectedValue(prismaLikeError());
    deleteFile.mockRejectedValue(prismaLikeError());
    await attachPurchaseInvoiceFile('inv-1', form(pdf));
    const logged = loggedText();
    expect(logged).not.toContain('k/factura.pdf');
    expect(logged).not.toContain('mi-empresa');
    expect(logged).not.toContain('0001-00000123');
    expect(logged).not.toContain(SECRET);
    expect(logged).toContain('inv-1');
    expect(logged).toContain('P2002');
  });

  it('si falla la base borra el archivo subido', async () => {
    updateManyInvoices.mockRejectedValue(new Error('db caída'));
    const result = await attachPurchaseInvoiceFile('inv-1', form(pdf));
    expect(result).toEqual({ ok: false, error: 'No se pudo adjuntar el archivo' });
    expect(deleteFile).toHaveBeenCalledWith('k/factura.pdf');
  });

  it('si además falla el borrado lo registra', async () => {
    updateManyInvoices.mockRejectedValue(new Error('db caída'));
    deleteFile.mockRejectedValue(new Error('storage caído'));
    const result = await attachPurchaseInvoiceFile('inv-1', form(pdf));
    expect(result.ok).toBe(false);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('si la factura cambió (0 filas) borra el archivo subido', async () => {
    updateManyInvoices.mockResolvedValue({ count: 0 });
    expect((await attachPurchaseInvoiceFile('inv-1', form(pdf))).ok).toBe(false);
    expect(deleteFile).toHaveBeenCalledWith('k/factura.pdf');
  });
});
