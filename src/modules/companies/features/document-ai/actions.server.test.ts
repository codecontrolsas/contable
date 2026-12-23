import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.fn();
const upsert = vi.fn();
const loadSettings = vi.fn();
const testConnection = vi.fn();
const encryptionReady = vi.fn();
const logInfo = vi.fn();
const logError = vi.fn();
const loadMeta = vi.fn();
const activeCompany = vi.hoisted(() => vi.fn(async (): Promise<string | null> => 'company-1'));
const RAW_KEY = '  sk-ant-xxxxxxxxxxxxxxxx4f2a\n';
const TRIMMED = 'sk-ant-xxxxxxxxxxxxxxxx4f2a';
const MISSING = 'Falta configurar ARCA_ENCRYPTION_KEY';

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn(async () => undefined) }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: () => activeCompany() }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: (...a: unknown[]) => logError(...a), info: logInfo, warn: vi.fn() } }));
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
  DOCUMENT_AI_KEY_COLUMNS: {
    anthropic: { key: 'anthropicKey', last4: 'anthropicKeyLast4' },
    minimax: { key: 'minimaxKey', last4: 'minimaxKeyLast4' },
    xai: { key: 'xaiKey', last4: 'xaiKeyLast4' },
    deepseek: { key: 'deepseekKey', last4: 'deepseekKeyLast4' },
  },
  loadDocumentAiSettings: (id: string) => loadSettings(id),
  loadDocumentAiSettingsWithMeta: (id: string, opts?: unknown) => loadMeta(id, opts),
}));
vi.mock('@/shared/lib/document-ai/connection.server', () => ({
  testDocumentAiConnection: (config: unknown) => testConnection(config),
}));

const { getDocumentAiSettings, saveDocumentAiSettings, testDocumentAiSettings } = await import('./actions.server');
const { revalidatePath } = await import('next/cache');

const { DEFAULT_DOCUMENT_AI_MODEL } = await import('@/shared/lib/document-ai/models');
const claude = { provider: 'anthropic', model: 'claude-opus-5-5' } as const;

beforeEach(() => {
  for (const fn of [findUnique, upsert, loadSettings, loadMeta, testConnection, logInfo, logError]) fn.mockReset();
  vi.mocked(revalidatePath).mockClear();
  encryptionReady.mockReturnValue(true);
  findUnique.mockResolvedValue(null);
  loadSettings.mockResolvedValue(null);
  loadMeta.mockResolvedValue(null);
  activeCompany.mockResolvedValue('company-1');
  testConnection.mockResolvedValue({ ok: true });
});

const keys = (over: Record<string, string | null> = {}) => ({
  anthropic: null,
  minimax: null,
  xai: null,
  deepseek: null,
  ...over,
});

const meta = (over: Record<string, unknown> = {}) => ({
  settings: { ...claude, keys: keys() },
  keyLast4: { anthropic: null, minimax: null, xai: null, deepseek: null },
  keyStored: { anthropic: false, minimax: false, xai: false, deepseek: false },
  ...over,
});

describe('getDocumentAiSettings', () => {
  it('sin fila devuelve Claude, Opus 5.5 y sin claves', async () => {
    expect(await getDocumentAiSettings()).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      keys: {
        anthropic: { last4: null, unreadable: false },
        minimax: { last4: null, unreadable: false },
        xai: { last4: null, unreadable: false },
        deepseek: { last4: null, unreadable: false },
      },
      encryptionReady: true,
    });
  });

  it('lee la fila una sola vez (sin consulta aparte a prisma)', async () => {
    loadMeta.mockResolvedValue(meta());
    await getDocumentAiSettings();
    expect(loadMeta).toHaveBeenCalledTimes(1);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('clave guardada que no descifra → unreadable, sin devolver la clave', async () => {
    loadMeta.mockResolvedValue(
      meta({
        keyLast4: { anthropic: '4f2a', minimax: null, xai: null, deepseek: null },
        keyStored: { anthropic: true, minimax: false, xai: false, deepseek: false },
      })
    );
    const view = await getDocumentAiSettings();
    expect(view.keys.anthropic.unreadable).toBe(true);
    expect(view.keys.minimax.unreadable).toBe(false);
    expect(JSON.stringify(view)).not.toContain('anthropicKey"');
  });

  it('sin cifrado en el servidor no marca las claves como ilegibles', async () => {
    encryptionReady.mockReturnValue(false);
    loadMeta.mockResolvedValue(
      meta({
        keyLast4: { anthropic: '4f2a', minimax: null, xai: null, deepseek: null },
        keyStored: { anthropic: true, minimax: false, xai: false, deepseek: false },
      })
    );
    const view = await getDocumentAiSettings();
    expect(view).toMatchObject({ keys: { anthropic: { unreadable: false, last4: '4f2a' } }, encryptionReady: false });
  });

  it('clave legible → últimos 4 y no unreadable', async () => {
    loadMeta.mockResolvedValue(
      meta({
        settings: { provider: 'minimax', model: 'MiniMax-M4', keys: keys({ minimax: 'k'.repeat(30) }) },
        keyLast4: { anthropic: null, minimax: 'abcd', xai: null, deepseek: null },
        keyStored: { anthropic: false, minimax: true, xai: false, deepseek: false },
      })
    );
    const view = await getDocumentAiSettings();
    expect(view).toMatchObject({ provider: 'minimax', keys: { minimax: { last4: 'abcd', unreadable: false } } });
  });

  it('sin empresa activa lanza', async () => {
    activeCompany.mockResolvedValueOnce(null);
    await expect(getDocumentAiSettings()).rejects.toThrow('No hay empresa activa');
  });
});

describe('saveDocumentAiSettings', () => {
  it('guarda la clave recortada, cifrada, con sus últimos 4, para la empresa activa', async () => {
    const result = await saveDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
    expect(result).toEqual({ ok: true, data: null });
    const args = upsert.mock.calls[0][0];
    expect(args.where).toEqual({ companyId: 'company-1' });
    expect(args.update.anthropicKeyLast4).toBe('4f2a');
    expect(Buffer.from(args.update.anthropicKey).toString()).toBe('enc:' + TRIMMED);
    expect(args.create).toMatchObject({ companyId: 'company-1', updatedBy: 'user-1', provider: 'anthropic' });
  });

  it('nunca devuelve ni registra la clave', async () => {
    const result = await saveDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
    expect(JSON.stringify(result)).not.toContain('sk-ant');
    expect(JSON.stringify(logInfo.mock.calls)).not.toContain('sk-ant');
    expect(JSON.stringify(logInfo.mock.calls)).not.toContain('4f2a');
  });

  it('revalida la pantalla y los listados de compras y ventas', async () => {
    await saveDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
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
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: TRIMMED, minimax: null }) });
    const result = await saveDocumentAiSettings({ ...claude, clearKeys: { anthropic: true } });
    expect(result).toEqual({ ok: false, error: 'Para usar Claude cargá su clave' });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('quitar la clave del otro proveedor la deja en null (clave y last4)', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: TRIMMED, minimax: 'm'.repeat(30) }) });
    await saveDocumentAiSettings({ ...claude, clearKeys: { minimax: true } });
    expect(upsert.mock.calls[0][0].update).toMatchObject({ minimaxKey: null, minimaxKeyLast4: null });
  });

  it('clave escrita y clearKeys del mismo proveedor: se guarda', async () => {
    const result = await saveDocumentAiSettings({
      ...claude,
      keys: { anthropic: RAW_KEY },
      clearKeys: { anthropic: true },
    });
    expect(result.ok).toBe(true);
    expect(upsert).toHaveBeenCalled();
  });

  it('conserva la clave guardada si no se escribe otra', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: TRIMMED, minimax: null }) });
    const result = await saveDocumentAiSettings({ ...claude, model: 'claude-haiku-5-5' });
    expect(result.ok).toBe(true);
    expect(upsert.mock.calls[0][0].update).not.toHaveProperty('anthropicKey');
  });

  it('Grok sin clave → "Para usar Grok (xAI) cargá su clave"', async () => {
    const result = await saveDocumentAiSettings({ provider: 'xai', model: DEFAULT_DOCUMENT_AI_MODEL.xai });
    expect(result).toEqual({ ok: false, error: 'Para usar Grok (xAI) cargá su clave' });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('clave de DeepSeek: cifrada en deepseekKey con sus últimos 4 y el log lista keysChanged', async () => {
    const key = 'sk-deepseek-' + 'x'.repeat(16) + 'wxyz';
    const result = await saveDocumentAiSettings({
      provider: 'deepseek',
      model: DEFAULT_DOCUMENT_AI_MODEL.deepseek,
      keys: { deepseek: key },
    });
    expect(result).toEqual({ ok: true, data: null });
    const update = upsert.mock.calls[0][0].update;
    expect(update.deepseekKeyLast4).toBe('wxyz');
    expect(Buffer.from(update.deepseekKey).toString()).toBe('enc:' + key);
    expect(update).not.toHaveProperty('anthropicKey');
    expect(logInfo.mock.calls[0][1].data.keysChanged).toEqual(['deepseek']);
    expect(JSON.stringify(logInfo.mock.calls)).not.toContain('wxyz');
  });

  it('quitar la clave de Grok (no activo) la deja en null', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: TRIMMED, xai: 'x'.repeat(30) }) });
    await saveDocumentAiSettings({ ...claude, clearKeys: { xai: true } });
    expect(upsert.mock.calls[0][0].update).toMatchObject({ xaiKey: null, xaiKeyLast4: null });
  });

  it('modelo de otro proveedor → "Elegí un modelo de la lista"', async () => {
    const result = await saveDocumentAiSettings({ provider: 'minimax', model: 'claude-opus-5-5', keys: { minimax: 'm'.repeat(30) } });
    expect(result).toEqual({ ok: false, error: 'Elegí un modelo de la lista' });
  });

  it('clave demasiado corta → "La clave parece incompleta"', async () => {
    const result = await saveDocumentAiSettings({ ...claude, keys: { anthropic: 'corta' } });
    expect(result).toEqual({ ok: false, error: 'La clave parece incompleta' });
  });

  it('sin empresa activa lanza', async () => {
    activeCompany.mockResolvedValueOnce(null);
    await expect(saveDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } })).rejects.toThrow('No hay empresa activa');
  });

  it('un error inesperado registra el tipo de error y la empresa, nunca el payload', async () => {
    upsert.mockRejectedValue(Object.assign(new TypeError('boom ' + TRIMMED), { code: 'P2002' }));
    const result = await saveDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
    expect(result.ok).toBe(false);
    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('TypeError');
    expect(logged).toContain('P2002');
    expect(logged).toContain('company-1');
    expect(logged).not.toContain('4f2a');
    expect(logged).not.toContain('boom');
  });

  it('sin cifrado → CREDENTIAL_ENCRYPTION_MISSING', async () => {
    encryptionReady.mockReturnValue(false);
    const result = await saveDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(MISSING);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('testDocumentAiSettings', () => {
  it('usa la clave guardada del proveedor elegido (Grok)', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: TRIMMED, xai: 'grok'.repeat(8) }) });
    await testDocumentAiSettings({ provider: 'xai', model: DEFAULT_DOCUMENT_AI_MODEL.xai });
    expect(testConnection).toHaveBeenCalledWith({
      provider: 'xai',
      model: DEFAULT_DOCUMENT_AI_MODEL.xai,
      apiKey: 'grok'.repeat(8),
    });
  });

  it('usa la clave escrita (recortada) si la hay', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: 'guardada'.repeat(4), minimax: null }) });
    const result = await testDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
    expect(result).toEqual({ ok: true, data: null });
    expect(testConnection).toHaveBeenCalledWith({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: TRIMMED });
  });

  it('si no se escribió, usa la guardada', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: 'guardada'.repeat(4), minimax: null }) });
    await testDocumentAiSettings(claude);
    expect(testConnection).toHaveBeenCalledWith({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'guardada'.repeat(4) });
  });

  it('sin clave → "Cargá la clave de MiniMax para probarla"', async () => {
    const result = await testDocumentAiSettings({ provider: 'minimax', model: 'MiniMax-M4' });
    expect(result).toEqual({ ok: false, error: 'Cargá la clave de MiniMax para probarla' });
    expect(testConnection).not.toHaveBeenCalled();
  });

  it('clave del proveedor marcada como quitada y sin clave nueva → no usa la guardada', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: 'guardada'.repeat(4), minimax: null }) });
    const result = await testDocumentAiSettings({ ...claude, clearKeys: { anthropic: true } });
    expect(result).toEqual({ ok: false, error: 'Cargá la clave de Claude para probarla' });
    expect(testConnection).not.toHaveBeenCalled();
  });

  it('marcada como quitada pero con clave nueva escrita → prueba la nueva', async () => {
    loadSettings.mockResolvedValue({ ...claude, keys: keys({ anthropic: 'guardada'.repeat(4), minimax: null }) });
    await testDocumentAiSettings({ ...claude, clearKeys: { anthropic: true }, keys: { anthropic: RAW_KEY } });
    expect(testConnection).toHaveBeenCalledWith({ provider: 'anthropic', model: 'claude-opus-5-5', apiKey: TRIMMED });
  });

  it('error de conexión → mensaje de testDocumentAiConnection', async () => {
    testConnection.mockResolvedValue({ ok: false, error: 'La clave no es válida.' });
    const result = await testDocumentAiSettings({ ...claude, keys: { anthropic: RAW_KEY } });
    expect(result).toEqual({ ok: false, error: 'La clave no es válida.' });
  });
});
