import { describe, it, expect } from 'vitest';
import { commercialIntegrationSchema, integrationDefaults } from './integration-schema';

const keys = Object.keys(commercialIntegrationSchema.shape).sort();

describe('integrationDefaults', () => {
  it('sin configuración, todas las cuentas quedan en null y el formulario valida', () => {
    const defaults = integrationDefaults(null);
    expect(Object.keys(defaults).sort()).toEqual(keys);
    expect(Object.values(defaults).every((v) => v === null)).toBe(true);
    expect(commercialIntegrationSchema.safeParse(defaults).success).toBe(true);
  });

  it('toma solo las cuentas del formulario y completa con null las que faltan', () => {
    const defaults = integrationDefaults({
      id: 'settings-1',
      companyId: 'company-1',
      salesAccountId: 'acc-ventas',
      perceptionIvaSufferedAccountId: 'acc-perc-iva',
      fixedAssetAccountId: undefined,
    });
    expect(Object.keys(defaults).sort()).toEqual(keys);
    expect(defaults.salesAccountId).toBe('acc-ventas');
    expect(defaults.perceptionIvaSufferedAccountId).toBe('acc-perc-iva');
    expect(defaults.fixedAssetAccountId).toBeNull();
    expect(commercialIntegrationSchema.safeParse(defaults).success).toBe(true);
  });
});

describe('commercialIntegrationSchema', () => {
  it('incluye la cuenta de diferencias por redondeo', () => {
    expect(keys).toContain('roundingDifferencesAccountId');
    expect(integrationDefaults({ roundingDifferencesAccountId: 'abc' }).roundingDifferencesAccountId).toBe('abc');
    expect(integrationDefaults(null).roundingDifferencesAccountId).toBeNull();
  });

  it('incluye las cuentas de percepciones percibidas y sufridas', () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        'perceptionIvaCollectedAccountId',
        'perceptionIibbCollectedAccountId',
        'perceptionIvaSufferedAccountId',
        'perceptionIibbSufferedAccountId',
      ])
    );
  });

  it('"Sin asignar" se guarda como null', () => {
    const parsed = commercialIntegrationSchema.parse({
      ...integrationDefaults(null),
      perceptionIibbSufferedAccountId: '__clear__',
    });
    expect(parsed.perceptionIibbSufferedAccountId).toBeNull();
  });

  it('un selector que quedó vacío ("") se guarda como null', () => {
    const parsed = commercialIntegrationSchema.parse({
      ...integrationDefaults(null),
      perceptionIvaSufferedAccountId: '',
      salesAccountId: '',
    });
    expect(parsed.perceptionIvaSufferedAccountId).toBeNull();
    expect(parsed.salesAccountId).toBeNull();
  });
});
