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

const { lookupLeadCuit, canLookupLeadCuit } = await import('./padron.server');

const VALID_CUIT = '30-54668997-9';

beforeEach(() => {
  vi.clearAllMocks();
  checkPermission.mockResolvedValue({ allowed: true });
  hasActiveArcaCredential.mockResolvedValue(true);
});

describe('lookupLeadCuit', () => {
  it('chequea el permiso de crear leads', async () => {
    lookupTaxpayer.mockResolvedValue({ found: false });
    await lookupLeadCuit(VALID_CUIT);
    expect(checkPermission).toHaveBeenCalledWith('commercial.leads', 'create');
  });

  it('sin permiso devuelve el mensaje y no consulta ARCA', async () => {
    checkPermission.mockResolvedValue({ allowed: false });
    expect(await lookupLeadCuit(VALID_CUIT)).toEqual({
      found: false,
      errorMessage: 'No tenés permiso para consultar el padrón de ARCA',
    });
    expect(lookupTaxpayer).not.toHaveBeenCalled();
  });

  it('CUIT inválido: el mismo mensaje que clientes, sin llamar a ARCA', async () => {
    expect(await lookupLeadCuit('30-54668997-1')).toEqual({
      found: false,
      errorMessage: 'El CUIT no es válido: revisá los 11 dígitos y el dígito verificador',
    });
    expect(lookupTaxpayer).not.toHaveBeenCalled();
  });

  it('sin credencial activa: error sin llamar a ARCA', async () => {
    hasActiveArcaCredential.mockResolvedValue(false);
    const r = await lookupLeadCuit(VALID_CUIT);
    expect(r.errorMessage).toBe('Configurá una credencial de ARCA activa para consultar el padrón');
    expect(lookupTaxpayer).not.toHaveBeenCalled();
  });

  it('devuelve razón social y domicilio en una línea', async () => {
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
    const r = await lookupLeadCuit(VALID_CUIT);
    expect(lookupTaxpayer).toHaveBeenCalledWith('company-1', '30546689979');
    expect(r).toEqual({
      found: true,
      data: { name: 'ACME SA', address: 'AV SIEMPREVIVA 742, CP 2000, ROSARIO, SANTA FE' },
    });
  });

  it('sin domicilio en el padrón: address null', async () => {
    lookupTaxpayer.mockResolvedValue({
      found: true,
      data: { cuit: '30546689979', legalName: 'ACME SA', taxCondition: 'RESPONSABLE_INSCRIPTO' },
    });
    expect((await lookupLeadCuit(VALID_CUIT)).data).toEqual({ name: 'ACME SA', address: null });
  });

  it('CUIT no encontrado: devuelve el mensaje de ARCA', async () => {
    lookupTaxpayer.mockResolvedValue({ found: false, errorMessage: 'No existe persona con ese ID' });
    expect(await lookupLeadCuit(VALID_CUIT)).toEqual({ found: false, errorMessage: 'No existe persona con ese ID' });
  });

  it('nunca tira: un error inesperado vuelve como errorMessage', async () => {
    lookupTaxpayer.mockRejectedValue(new Error('boom'));
    const r = await lookupLeadCuit(VALID_CUIT);
    expect(r).toEqual({ found: false, errorMessage: 'No se pudo consultar el padrón de ARCA. Intentá de nuevo.' });
  });
});

describe('canLookupLeadCuit', () => {
  it('false sin permiso de crear leads, aunque haya credencial', async () => {
    checkPermission.mockResolvedValue({ allowed: false });
    expect(await canLookupLeadCuit()).toBe(false);
    expect(checkPermission).toHaveBeenCalledWith('commercial.leads', 'create');
  });

  it('true solo con permiso y credencial activa', async () => {
    expect(await canLookupLeadCuit()).toBe(true);
    hasActiveArcaCredential.mockResolvedValue(false);
    expect(await canLookupLeadCuit()).toBe(false);
  });
});
