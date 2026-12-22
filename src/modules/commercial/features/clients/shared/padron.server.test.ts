import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const lookupTaxpayer = vi.hoisted(() => vi.fn());
const hasActiveArcaCredential = vi.hoisted(() => vi.fn());
const checkPermission = vi.hoisted(() => vi.fn());

vi.mock('@/shared/lib/arca/service.server', () => ({ lookupTaxpayer }));
vi.mock('@/shared/lib/arca/active-credential.server', () => ({ hasActiveArcaCredential }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

const { lookupClientCuit, canLookupClientCuit } = await import('./padron.server');

const VALID_CUIT = '30-54668997-9';

beforeEach(() => {
  vi.clearAllMocks();
  checkPermission.mockResolvedValue({ allowed: true });
  hasActiveArcaCredential.mockResolvedValue(true);
});

describe('lookupClientCuit', () => {
  it('chequea el permiso de crear clientes', async () => {
    lookupTaxpayer.mockResolvedValue({ found: false });
    await lookupClientCuit(VALID_CUIT);
    expect(checkPermission).toHaveBeenCalledWith('commercial.clients', 'create');
  });

  it('sin permiso devuelve un mensaje y no consulta ARCA', async () => {
    checkPermission.mockResolvedValue({ allowed: false });
    const r = await lookupClientCuit(VALID_CUIT);
    expect(r.found).toBe(false);
    expect(r.errorMessage).toBeTruthy();
    expect(lookupTaxpayer).not.toHaveBeenCalled();
  });

  it('CUIT inválido: error sin llamar a ARCA', async () => {
    const r = await lookupClientCuit('30-54668997-1');
    expect(r).toEqual({ found: false, errorMessage: expect.stringContaining('CUIT') });
    expect(lookupTaxpayer).not.toHaveBeenCalled();
  });

  it('sin credencial activa: error sin llamar a ARCA', async () => {
    hasActiveArcaCredential.mockResolvedValue(false);
    const r = await lookupClientCuit(VALID_CUIT);
    expect(r.found).toBe(false);
    expect(r.errorMessage).toContain('credencial');
    expect(lookupTaxpayer).not.toHaveBeenCalled();
  });

  it('mapea el resultado del padrón (sin el cuit) usando solo dígitos', async () => {
    lookupTaxpayer.mockResolvedValue({
      found: true,
      data: {
        cuit: '30546689979',
        legalName: 'ACME SA',
        taxCondition: 'RESPONSABLE_INSCRIPTO',
        address: 'AV SIEMPREVIVA 742',
        city: 'ROSARIO',
        province: 'SANTA FE',
        zipCode: '2000',
      },
    });
    const r = await lookupClientCuit(VALID_CUIT);
    expect(lookupTaxpayer).toHaveBeenCalledWith('company-1', '30546689979');
    expect(r).toEqual({
      found: true,
      data: {
        legalName: 'ACME SA',
        taxCondition: 'RESPONSABLE_INSCRIPTO',
        address: 'AV SIEMPREVIVA 742',
        city: 'ROSARIO',
        province: 'SANTA FE',
        zipCode: '2000',
      },
    });
  });

  it('CUIT no encontrado: devuelve el mensaje de ARCA', async () => {
    lookupTaxpayer.mockResolvedValue({ found: false, errorMessage: 'No existe persona con ese ID' });
    expect(await lookupClientCuit(VALID_CUIT)).toEqual({
      found: false,
      errorMessage: 'No existe persona con ese ID',
    });
  });

  it('nunca tira: un error inesperado vuelve como errorMessage', async () => {
    lookupTaxpayer.mockRejectedValue(new Error('boom'));
    const r = await lookupClientCuit(VALID_CUIT);
    expect(r.found).toBe(false);
    expect(r.errorMessage).toBeTruthy();
  });
});

describe('canLookupClientCuit', () => {
  it('false sin permiso de crear, aunque haya credencial activa', async () => {
    checkPermission.mockImplementation(async (_m: string, action: string) => ({ allowed: action !== 'create' }));
    expect(await canLookupClientCuit()).toBe(false);
    expect(checkPermission).toHaveBeenCalledWith('commercial.clients', 'create');
  });

  it('true solo con permiso y credencial activa', async () => {
    expect(await canLookupClientCuit()).toBe(true);
    hasActiveArcaCredential.mockResolvedValue(false);
    expect(await canLookupClientCuit()).toBe(false);
  });
});
