import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const findUnique = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/prisma', () => ({ prisma: { companyDocumentAiSettings: { findUnique } } }));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));
const decryptCredential = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/crypto/credentials.server', () => ({ decryptCredential }));

const { loadDocumentAiSettings, loadDocumentAiSettingsWithMeta, getCompanyDocumentAiConfig, DOCUMENT_AI_KEY_COLUMNS } = await import('./company-config.server');

const row = {
  provider: 'anthropic',
  model: 'claude-opus-5-5',
  anthropicKey: Buffer.from('cifrada-a'),
  minimaxKey: Buffer.from('cifrada-m'),
  xaiKey: null,
  deepseekKey: null,
};

beforeEach(() => {
  findUnique.mockReset();
  decryptCredential.mockReset();
  Object.values(log).forEach((fn) => fn.mockReset());
  decryptCredential.mockImplementation((data: Buffer) => Buffer.from(data.toString().replace('cifrada-', 'clave-')));
});

describe('loadDocumentAiSettings', () => {
  it('sin fila devuelve null', async () => {
    findUnique.mockResolvedValue(null);
    await expect(loadDocumentAiSettings('c1')).resolves.toBeNull();
  });

  it('lee la fila de la empresa pedida y descifra las claves', async () => {
    findUnique.mockResolvedValue(row);
    await expect(loadDocumentAiSettings('c1')).resolves.toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      keys: { anthropic: 'clave-a', minimax: 'clave-m', xai: null, deepseek: null },
    });
    expect(findUnique.mock.calls[0][0]).toMatchObject({ where: { companyId: 'c1' } });
  });

  it('una clave ausente queda en null sin descifrar', async () => {
    findUnique.mockResolvedValue({ ...row, minimaxKey: null });
    expect(await loadDocumentAiSettings('c1')).toMatchObject({ keys: { anthropic: 'clave-a', minimax: null } });
    expect(decryptCredential).toHaveBeenCalledTimes(1);
  });

  it('una clave que no se puede descifrar queda en null y se avisa sin la clave', async () => {
    findUnique.mockResolvedValue(row);
    decryptCredential.mockImplementation((data: Buffer) => {
      if (data.toString() === 'cifrada-a') throw new Error('Unsupported state or unable to authenticate data');
      return Buffer.from('clave-m');
    });
    const result = await loadDocumentAiSettings('c1');
    expect(result).toMatchObject({ keys: { anthropic: null, minimax: 'clave-m' } });
    expect(log.warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(log.warn.mock.calls);
    expect(logged).toContain('c1');
    expect(logged).toContain('anthropic');
    expect(logged).not.toContain('clave-m');
    expect(logged).not.toContain('cifrada');
  });
});

describe('loadDocumentAiSettingsWithMeta', () => {
  it('lee la fila una vez y devuelve ajustes, últimos 4 y si hay clave guardada', async () => {
    findUnique.mockResolvedValue({ ...row, minimaxKey: null, anthropicKeyLast4: '4f2a', minimaxKeyLast4: null });
    const result = await loadDocumentAiSettingsWithMeta('c1');
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      settings: {
        provider: 'anthropic',
        model: 'claude-opus-5-5',
        keys: { anthropic: 'clave-a', minimax: null, xai: null, deepseek: null },
      },
      keyLast4: { anthropic: '4f2a', minimax: null, xai: null, deepseek: null },
      keyStored: { anthropic: true, minimax: false, xai: false, deepseek: false },
    });
  });

  it('con decrypt:false no descifra ni avisa', async () => {
    findUnique.mockResolvedValue({ ...row, anthropicKeyLast4: '4f2a', minimaxKeyLast4: 'abcd' });
    const result = await loadDocumentAiSettingsWithMeta('c1', { decrypt: false });
    expect(decryptCredential).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      keyStored: { anthropic: true, minimax: true },
      keyLast4: { anthropic: '4f2a' },
    });
  });

  it('sin fila devuelve null', async () => {
    findUnique.mockResolvedValue(null);
    await expect(loadDocumentAiSettingsWithMeta('c1')).resolves.toBeNull();
  });
});

describe('Grok y DeepSeek', () => {
  it('lee, descifra y guarda los últimos 4 de las claves nuevas', async () => {
    findUnique.mockResolvedValue({
      ...row,
      provider: 'deepseek',
      model: 'deepseek-flash',
      anthropicKey: null,
      minimaxKey: null,
      xaiKey: Buffer.from('cifrada-x'),
      xaiKeyLast4: 'wxyz',
      deepseekKey: Buffer.from('cifrada-d'),
      deepseekKeyLast4: '1234',
    });
    const result = await loadDocumentAiSettingsWithMeta('c1');
    expect(result?.settings.keys).toEqual({ anthropic: null, minimax: null, xai: 'clave-x', deepseek: 'clave-d' });
    expect(result?.keyLast4).toMatchObject({ xai: 'wxyz', deepseek: '1234' });
    expect(result?.keyStored).toMatchObject({ xai: true, deepseek: true });
    await expect(getCompanyDocumentAiConfig('c1')).resolves.toEqual({
      provider: 'deepseek',
      model: 'deepseek-flash',
      apiKey: 'clave-d',
    });
  });

  it('las columnas de cada proveedor están en DOCUMENT_AI_KEY_COLUMNS', () => {
    expect(DOCUMENT_AI_KEY_COLUMNS.xai).toEqual({ key: 'xaiKey', last4: 'xaiKeyLast4' });
    expect(DOCUMENT_AI_KEY_COLUMNS.deepseek).toEqual({ key: 'deepseekKey', last4: 'deepseekKeyLast4' });
  });
});

describe('getCompanyDocumentAiConfig', () => {
  it('combina la lectura con la resolución', async () => {
    findUnique.mockResolvedValue(row);
    await expect(getCompanyDocumentAiConfig('c1')).resolves.toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      apiKey: 'clave-a',
    });
    await expect(getCompanyDocumentAiConfig('c1', 'anthropic-backup')).resolves.toMatchObject({ model: 'claude-opus-4-8' });
  });

  it('sin configuración devuelve null', async () => {
    findUnique.mockResolvedValue(null);
    await expect(getCompanyDocumentAiConfig('c1')).resolves.toBeNull();
  });
});
