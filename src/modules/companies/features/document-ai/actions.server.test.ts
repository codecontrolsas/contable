import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.fn();
const upsert = vi.fn();
const loadSettings = vi.fn();
const testConnection = vi.fn();
const encryptionReady = vi.fn();
const logInfo = vi.fn();
const RAW_KEY = '  sk-ant-xxxxxxxxxxxxxxxx4f2a\n';
const TRIMMED = 'sk-ant-xxxxxxxxxxxxxxxx4f2a';
const MISSING = 'Falta configurar ARCA_ENCRYPTION_KEY';

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: logInfo, warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { companyDocumentAiSettings: { findUnique, upsert } },
}));
vi.mock('@/shared/lib/crypto/credentials.server', () => ({
  CREDENTIAL_ENCRYPTION_MISSING: 'Falta configurar ARCA_ENCRYPTION_KEY en el servidor',
  isCredentialEncryptionReady: () => encryptionReady(),
  encryptCredential: (data: Buffer) => Buffer.concat([Buffer.from('enc:'), data]),
}));
vi.mock('@/shared/lib/document-ai/company-config.server', () => ({
  loadDocumentAiSettings: (id: string) => loadSettings(id),
}));
vi.mock('@/shared/lib/document-ai/connection.server', () => ({
  testDocumentAiConnection: (config: unknown) => testConnection(config),
}));

const { getDocumentAiSettings, saveDocumentAiSettings, testDocumentAiSettings } = await import('./actions.server');
const { revalidatePath } = await import('next/cache');

const claude = { provider: 'anthropic', model: 'claude-opus-5-5' } as const;

beforeEach(() => {
  for (const fn of [findUnique, upsert, loadSettings, testConnection, logInfo]) fn.mockReset();
  vi.mocked(revalidatePath).mockClear();
  encryptionReady.mockReturnValue(true);
  findUnique.mockResolvedValue(null);
  loadSettings.mockResolvedValue(null);
  testConnection.mockResolvedValue({ ok: true });
});

describe('getDocumentAiSettings', () => {
  it('sin fila devuelve Claude, Opus 5.5 y sin claves', async () => {
    expect(await getDocumentAiSettings()).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      anthropicKeyLast4: null,
      minimaxKeyLast4: null,
      anthropicKeyUnreadable: false,
      minimaxKeyUnreadable: false,
      encryptionReady: true,
    });
  });

  it('clave guardada que no descifra → unreadable, sin devolver la clave', async () => {
    findUnique.mockResolvedValue({
      provider: 'anthropic', model: 'claude-opus-5-5',
      anthropicKey: new Uint8Array([1, 2]), anthropicKeyLast4: '4f2a', minimaxKey: null, minimaxKeyLast4: null,
    });
    loadSettings.mockResolvedValue({ ...claude, anthropicKey: null, minimaxKey: null });
    const view = await getDocumentAiSettings();
    expect(view.anthropicKeyUnreadable).toBe(true);
    expect(view.minimaxKeyUnreadable).toBe(false);
    expect(JSON.stringify(view)).not.toContain('anthropicKey"');
  });

  it('clave legible → últimos 4 y no unreadable', async () => {
    findUnique.mockResolvedValue({
      provider: 'minimax', model: 'MiniMax-M4',
      anthropicKey: null, anthropicKeyLast4: null, minimaxKey: new Uint8Array([1]), minimaxKeyLast4: 'abcd',
    });
    loadSettings.mockResolvedValue({ provider: 'minimax', model: 'MiniMax-M4', anthropicKey: null, minimaxKey: 'k'.repeat(30) });
    const view = await getDocumentAiSettings();
    expect(view).toMatchObject({ provider: 'minimax', minimaxKeyLast4: 'abcd', minimaxKeyUnreadable: false });
  });
});

describe('saveDocumentAiSettings', () => {
  it('guarda la clave recortada, cifrada, con sus últimos 4, para la empresa activa', async () => {
    const result = await saveDocumentAiSettings({ ...claude, anthropicKey: RAW_KEY });
    expect(result).toEqual({ ok: true, data: null });
    const args = upsert.mock.calls[0][0];
    expect(args.where).toEqual({ companyId: 'company-1' });
    expect(args.update.anthropicKeyLast4).toBe('4f2a');
    expect(Buffer.from(args.update.anthropicKey).toString()).toBe('enc:' + TRIMMED);
    expect(args.create).toMatchObject({ companyId: 'company-1', updatedBy: 'user-1', provider: 'anthropic' });
  });

  it('nunca devuelve ni registra la clave', async () => {
    const result = await saveDocumentAiSettings({ ...claude, anthropicKey: RAW_KEY });
    expect(JSON.stringify(result)).not.toContain('sk-ant');
    expect(JSON.stringify(logInfo.mock.calls)).not.toContain('sk-ant');
    expect(JSON.stringify(logInfo.mock.calls)).not.toContain('4f2a');
  });

  it('revalida la pantalla y los listados de compras y ventas', async () => {
    await saveDocumentAiSettings({ ...claude, anthropicKey: RAW_KEY });
    const paths = vi.mocked(revalidatePath).mock.calls.map((c) => c[0]);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/dashboard/company/document-ai',
        '/dashboard/commercial/invoices',
        '/dashboard/commercial/purchases',
      ])
    );
  });

  it('MiniMax sin clave → no guarda', async () => {
    const result = await saveDocumentAiSettings({ provider: 'minimax', model: 'MiniMax-M4' });
    expect(result).toEqual({ ok: false, error: 'Para usar MiniMax cargá su clave' });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('quitar la clave del proveedor activo → no guarda', async () => {
    loadSettings.mockResolvedValue({ ...claude, anthropicKey: TRIMMED, minimaxKey: null });
    const result = await saveDocumentAiSettings({ ...claude, clearAnthropicKey: true });
    expect(result).toEqual({ ok: false, error: 'Para usar Claude cargá su clave' });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('quitar la clave del otro proveedor la deja en null (clave y last4)', async () => {
    loadSettings.mockResolvedValue({ ...claude, anthropicKey: TRIMMED, minimaxKey: 'm'.repeat(30) });
    await saveDocumentAiSettings({ ...claude, clearMinimaxKey: true });
    expect(upsert.mock.calls[0][0].update).toMatchObject({ minimaxKey: null, minimaxKeyLast4: null });
  });

  it('conserva la clave guardada si no se escribe otra', async () => {
    loadSettings.mockResolvedValue({ ...claude, anthropicKey: TRIMMED, minimaxKey: null });
    const result = await saveDocumentAiSettings({ ...claude, model: 'claude-haiku-5-5' });
    expect(result.ok).toBe(true);
    expect(upsert.mock.calls[0][0].update).not.toHaveProperty('anthropicKey');
  });

  it('modelo de otro proveedor → "Elegí un modelo de la lista"', async () => {
    const result = await saveDocumentAiSettings({ provider: 'minimax', model: 'claude-opus-5-5', minimaxKey: 'm'.repeat(30) });
    expect(result).toEqual({ ok: false, error: 'Elegí un modelo de la lista' });
  });

  it('clave demasiado corta → "La clave parece incompleta"', async () => {
    const result = await saveDocumentAiSettings({ ...claude, anthropicKey: 'corta' });
    expect(result).toEqual({ ok: false, error: 'La clave parece incompleta' });
  });

  it('sin cifrado → CREDENTIAL_ENCRYPTION_MISSING', async () => {
    encryptionReady.mockReturnValue(false);
    const result = await saveDocumentAiSettings({ ...claude, anthropicKey: RAW_KEY });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(MISSING);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('testDocumentAiSettings', () => {
  it('usa la clave escrita (recortada) si la hay', async () => {
    loadSettings.mockResolvedValue({ ...claude, anthropicKey: 'guardada'.repeat(4), minimaxKey: null });
    const result = await testDocumentAiSettings({ ...claude, anthropicKey: RAW_KEY });
    expect(result).toEqual({ ok: true, data: null });
    expect(testConnection).toHaveBeenCalledWith({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: TRIMMED });
  });

  it('si no se escribió, usa la guardada', async () => {
    loadSettings.mockResolvedValue({ ...claude, anthropicKey: 'guardada'.repeat(4), minimaxKey: null });
    await testDocumentAiSettings(claude);
    expect(testConnection).toHaveBeenCalledWith({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'guardada'.repeat(4) });
  });

  it('sin clave → "Cargá la clave de MiniMax para probarla"', async () => {
    const result = await testDocumentAiSettings({ provider: 'minimax', model: 'MiniMax-M4' });
    expect(result).toEqual({ ok: false, error: 'Cargá la clave de MiniMax para probarla' });
    expect(testConnection).not.toHaveBeenCalled();
  });

  it('error de conexión → mensaje de testDocumentAiConnection', async () => {
    testConnection.mockResolvedValue({ ok: false, error: 'La clave no es válida.' });
    const result = await testDocumentAiSettings({ ...claude, anthropicKey: RAW_KEY });
    expect(result).toEqual({ ok: false, error: 'La clave no es válida.' });
  });
});
