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
  company: { name: 'Empresa SA', taxId: '30-71234567-1' } as { name: string; taxId: string | null },
}));

const certInfo = vi.hoisted(() => ({
  cuit: '30712345671',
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
const { prisma } = await import('@/shared/lib/prisma');
const { ARCA_INVALID_CUIT_MESSAGE } = await import('./constants');

/** Resultado de error de una acción: el mensaje llega tal cual al usuario (no se oculta en producción). */
const failed = (error: string | RegExp) => ({
  ok: false,
  error: typeof error === 'string' ? error : expect.stringMatching(error),
});

const cred = (over: Partial<Cred>): Cred => ({
  id: 'cred-1',
  companyId: 'company-1',
  cuit: '30712345671',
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
  db.company = { name: 'Empresa SA', taxId: '30-71234567-1' };
  certInfo.cuit = '30712345671';
  certInfo.validTo = new Date('2099-01-01T00:00:00Z');
});

describe('generateArcaCsr', () => {
  it('rechaza si la empresa no tiene CUIT', async () => {
    db.company.taxId = null;
    expect(await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' })).toEqual(
      failed(ARCA_INVALID_CUIT_MESSAGE)
    );
  });

  it('rechaza un CUIT de 10 dígitos (sin dígito verificador)', async () => {
    db.company.taxId = '3071857848';
    expect(await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' })).toEqual(
      failed(ARCA_INVALID_CUIT_MESSAGE)
    );
    expect(db.creds).toHaveLength(0);
  });

  it('rechaza un CUIT con el dígito verificador incorrecto', async () => {
    db.company.taxId = '30-71234567-8';
    expect(await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' })).toEqual(
      failed(ARCA_INVALID_CUIT_MESSAGE)
    );
  });

  it('guarda la clave cifrada sin certificado y devuelve solo el CSR', async () => {
    const result = await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' });
    if (!result.ok) throw new Error(result.error);
    expect(result.data.csrPem).toBe('CSR');
    expect(db.creds[0]).toMatchObject({ cuit: '30712345671', certificate: null, isActive: false });
    expect(Object.keys(result.data)).not.toContain('privateKey');
  });

  it('un error inesperado no expone el detalle interno', async () => {
    vi.mocked(prisma.arcaCredential.upsert).mockRejectedValueOnce(new Error('connection refused'));
    expect(await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'contable' })).toEqual(
      failed('No se pudo generar la solicitud del certificado')
    );
  });
});

describe('uploadArcaCertificate', () => {
  it('rechaza un certificado de otro CUIT', async () => {
    db.creds = [cred({ certificate: null })];
    certInfo.cuit = '20111111112';
    expect(await actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'PEM' })).toEqual(
      failed(/^El certificado es del CUIT 20111111112/)
    );
  });

  it('guarda el certificado, el vencimiento y limpia los tickets cacheados', async () => {
    db.creds = [cred({ certificate: null, certificateExpiresAt: null })];
    expect(await actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'PEM' })).toEqual({
      ok: true,
      data: undefined,
    });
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
    expect(await actions.activateArcaCredential('cred-1')).toEqual(
      failed('La credencial todavía no tiene certificado')
    );
  });

  it('no activa una credencial vencida', async () => {
    db.creds = [cred({ certificateExpiresAt: new Date('2000-01-01T00:00:00Z') })];
    expect(await actions.activateArcaCredential('cred-1')).toEqual(failed(/vencido/));
  });
});

describe('deleteArcaCredential', () => {
  it('no borra credenciales de otra empresa', async () => {
    db.creds = [cred({ companyId: 'company-2' })];
    expect(await actions.deleteArcaCredential('cred-1')).toEqual(failed('Credencial no encontrada'));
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
    expect(await actions.generateArcaCsr({ environment: 'HOMOLOGACION', alias: 'x' })).toEqual(
      failed('El alias debe tener al menos 3 caracteres')
    );
  });

  it('un PEM demasiado grande se rechaza antes de procesarlo', async () => {
    db.creds = [cred({ certificate: null })];
    const tooBig = failed('El archivo es demasiado grande para ser un certificado o una clave');
    expect(
      await actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'A'.repeat(20_001) }),
    ).toEqual(tooBig);
    expect(
      await actions.importArcaKeyPair({ environment: 'HOMOLOGACION', certificatePem: 'PEM', privateKeyPem: 'K'.repeat(20_001) }),
    ).toEqual(tooBig);
  });
});

describe('certificado vencido', () => {
  beforeEach(() => {
    certInfo.validTo = new Date('2000-01-01T00:00:00Z');
  });

  it('uploadArcaCertificate lo rechaza', async () => {
    db.creds = [cred({ certificate: null, certificateExpiresAt: null })];
    expect(await actions.uploadArcaCertificate({ credentialId: 'cred-1', certificatePem: 'PEM' })).toEqual(
      failed('El certificado está vencido')
    );
    expect(db.creds[0].certificate).toBeNull();
  });

  it('importArcaKeyPair lo rechaza', async () => {
    expect(
      await actions.importArcaKeyPair({ environment: 'HOMOLOGACION', certificatePem: 'PEM', privateKeyPem: 'KEY' }),
    ).toEqual(failed('El certificado está vencido'));
    expect(db.creds).toHaveLength(0);
  });
});

describe('importArcaKeyPair con CUIT inválido', () => {
  it('rechaza un CUIT de 10 dígitos antes de mirar el certificado', async () => {
    db.company.taxId = '3071857848';
    expect(
      await actions.importArcaKeyPair({ environment: 'HOMOLOGACION', certificatePem: 'PEM', privateKeyPem: 'KEY' }),
    ).toEqual(failed(ARCA_INVALID_CUIT_MESSAGE));
  });
});

describe('getArcaSettings', () => {
  it('marca el CUIT de 10 dígitos como inválido', async () => {
    db.company.taxId = '3071857848';
    const settings = await actions.getArcaSettings();
    expect(settings).toMatchObject({ companyId: 'company-1', companyCuit: '3071857848', companyCuitValid: false });
  });

  it('acepta un CUIT con guiones y dígito verificador correcto', async () => {
    const settings = await actions.getArcaSettings();
    expect(settings).toMatchObject({ companyCuit: '30712345671', companyCuitValid: true });
  });
});
