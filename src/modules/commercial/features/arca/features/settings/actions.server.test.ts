import { beforeEach, describe, expect, it, vi } from 'vitest';

type Cred = {
  id: string;
  companyId: string;
  cuit: string;
  environment: string;
  isActive: boolean;
  certificate: Uint8Array | null;
  certificateExpiresAt: Date | null;
  privateKey: Uint8Array;
  token: string | null;
};

const db = vi.hoisted(() => ({
  creds: [] as Cred[],
  company: { name: 'Empresa SA', taxId: '30-71234567-8' } as { name: string; taxId: string | null },
}));

const certInfo = vi.hoisted(() => ({
  cuit: '30712345678',
  validTo: new Date('2099-01-01T00:00:00Z'),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/shared/lib/arca/crypto', () => ({
  encryptSecret: vi.fn((plain: string) => new TextEncoder().encode(`enc:${plain}`)),
  decryptSecret: vi.fn((data: Uint8Array) => Buffer.from(new TextDecoder().decode(data).slice(4))),
}));
vi.mock('@/shared/lib/arca/certificates', () => ({
  parseCertificate: vi.fn(() => ({ cuit: certInfo.cuit, validTo: certInfo.validTo, subject: 'x' })),
  assertKeyMatchesCertificate: vi.fn(),
  generateKeyAndCsr: vi.fn(() => ({ keyPem: 'KEY', csrPem: 'CSR' })),
}));
vi.mock('@/shared/lib/arca/service.server', () => ({
  checkArcaStatus: vi.fn(async () => ({ ok: true, detail: 'AppServer: OK' })),
  getArcaSalesPoints: vi.fn(async () => [{ number: 1, enabled: true }]),
  logArcaRequest: vi.fn(),
}));

const matches = (row: Cred, where: Partial<Cred>) =>
  Object.entries(where).every(([k, v]) => row[k as keyof Cred] === v);

vi.mock('@/shared/lib/prisma', () => {
  const arcaCredential = {
    findFirst: vi.fn(async ({ where }: { where: Partial<Cred> }) =>
      db.creds.find((c) => matches(c, where)) ?? null
    ),
    findMany: vi.fn(async () => db.creds),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Cred> }) => {
      const row = db.creds.find((c) => c.id === where.id)!;
      Object.assign(row, data);
      return row;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Partial<Cred>; data: Partial<Cred> }) => {
      db.creds.filter((c) => matches(c, where)).forEach((c) => Object.assign(c, data));
    }),
    deleteMany: vi.fn(async ({ where }: { where: Partial<Cred> }) => {
      db.creds = db.creds.filter((c) => !matches(c, where));
    }),
    upsert: vi.fn(
      async ({ create, update }: { create: Cred; update: Partial<Cred> }) => {
        const row = db.creds.find(
          (c) => c.companyId === create.companyId && c.environment === create.environment
        );
        if (row) return Object.assign(row, update);
        const created = { ...create, id: `cred-${db.creds.length + 1}` };
        db.creds.push(created);
        return created;
      }
    ),
  };
  return {
    prisma: {
      arcaCredential,
      arcaRequest: { findMany: vi.fn(async () => []) },
      company: { findUnique: vi.fn(async () => db.company) },
      $transaction: vi.fn(async (fn: (tx: { arcaCredential: typeof arcaCredential }) => unknown) =>
        fn({ arcaCredential })
      ),
    },
  };
});

const actions = await import('./actions.server');

const cred = (over: Partial<Cred>): Cred => ({
  id: 'cred-1',
  companyId: 'company-1',
  cuit: '30712345678',
  environment: 'HOMOLOGACION',
  isActive: false,
  certificate: new TextEncoder().encode('enc:CERT'),
  certificateExpiresAt: new Date('2099-01-01T00:00:00Z'),
  privateKey: new TextEncoder().encode('enc:KEY'),
  token: 'tok',
  ...over,
});

beforeEach(() => {
  db.creds = [];
  db.company = { name: 'Empresa SA', taxId: '30-71234567-8' };
  certInfo.cuit = '30712345678';
  certInfo.validTo = new Date('2099-01-01T00:00:00Z');
});

describe('generateArcaCsr', () => {
  it('rechaza si la empresa no tiene CUIT', async () => {
    db.company.taxId = null;
    await expect(
      actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' })
    ).rejects.toThrow('Cargá el CUIT de la empresa');
  });

  it('guarda la clave cifrada sin certificado y devuelve solo el CSR', async () => {
    const result = await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' });
    expect(result.csrPem).toBe('CSR');
    expect(db.creds[0]).toMatchObject({ cuit: '30712345678', certificate: null, isActive: false });
    expect(Object.keys(result)).not.toContain('privateKey');
  });
});

describe('uploadArcaCertificate', () => {
  it('rechaza un certificado de otro CUIT', async () => {
    db.creds = [cred({ certificate: null })];
    certInfo.cuit = '20111111112';
    await expect(
      actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'PEM' })
    ).rejects.toThrow('El certificado es del CUIT 20111111112');
  });

  it('guarda el certificado, el vencimiento y limpia los tickets cacheados', async () => {
    db.creds = [cred({ certificate: null, certificateExpiresAt: null })];
    await actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'PEM' });
    expect(db.creds[0].certificate).not.toBeNull();
    expect(db.creds[0].certificateExpiresAt).toEqual(certInfo.validTo);
    expect(db.creds[0].token).toBeNull();
  });
});

describe('activateArcaCredential', () => {
  it('deja una sola credencial activa', async () => {
    db.creds = [
      cred({ id: 'a', environment: 'HOMOLOGACION', isActive: true }),
      cred({ id: 'b', environment: 'PRODUCCION' }),
    ];
    await actions.activateArcaCredential('b');
    expect(db.creds.filter((c) => c.isActive).map((c) => c.id)).toEqual(['b']);
  });

  it('no activa una credencial sin certificado', async () => {
    db.creds = [cred({ certificate: null })];
    await expect(actions.activateArcaCredential('cred-1')).rejects.toThrow(
      'La credencial todavía no tiene certificado'
    );
  });

  it('no activa una credencial vencida', async () => {
    db.creds = [cred({ certificateExpiresAt: new Date('2000-01-01T00:00:00Z') })];
    await expect(actions.activateArcaCredential('cred-1')).rejects.toThrow('vencido');
  });
});

describe('deleteArcaCredential', () => {
  it('no borra credenciales de otra empresa', async () => {
    db.creds = [cred({ companyId: 'company-2' })];
    await expect(actions.deleteArcaCredential('cred-1')).rejects.toThrow('Credencial no encontrada');
    expect(db.creds).toHaveLength(1);
  });

  it('borra la credencial propia', async () => {
    db.creds = [cred({})];
    await actions.deleteArcaCredential('cred-1');
    expect(db.creds).toHaveLength(0);
  });
});

describe('validación de entradas', () => {
  it('un alias inválido devuelve el mensaje de Zod, no el JSON de los errores', async () => {
    await expect(actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'x' })).rejects.toThrowError(
      /^El alias debe tener al menos 3 caracteres$/,
    );
  });

  it('un PEM demasiado grande se rechaza antes de procesarlo', async () => {
    db.creds = [cred({ certificate: null })];
    await expect(
      actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'A'.repeat(20_001) }),
    ).rejects.toThrowError(/^El archivo es demasiado grande para ser un certificado o una clave$/);
    await expect(
      actions.importArcaKeyPair({ environment: 'HOMOLOGACION', certificatePem: 'PEM', privateKeyPem: 'K'.repeat(20_001) }),
    ).rejects.toThrowError(/^El archivo es demasiado grande para ser un certificado o una clave$/);
  });
});

describe('certificado vencido', () => {
  beforeEach(() => {
    certInfo.validTo = new Date('2000-01-01T00:00:00Z');
  });

  it('uploadArcaCertificate lo rechaza', async () => {
    db.creds = [cred({ certificate: null, certificateExpiresAt: null })];
    await expect(
      actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'PEM' }),
    ).rejects.toThrowError(/^El certificado está vencido$/);
    expect(db.creds[0].certificate).toBeNull();
  });

  it('importArcaKeyPair lo rechaza', async () => {
    await expect(
      actions.importArcaKeyPair({ environment: 'HOMOLOGACION', certificatePem: 'PEM', privateKeyPem: 'KEY' }),
    ).rejects.toThrowError(/^El certificado está vencido$/);
    expect(db.creds).toHaveLength(0);
  });
});
