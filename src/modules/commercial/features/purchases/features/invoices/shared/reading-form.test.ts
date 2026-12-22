import { describe, expect, it } from 'vitest';
import { validRaw } from '@/shared/lib/document-ai/__fixtures__/raw-invoice';
import { normalizeInvoice } from '@/shared/lib/document-ai/normalize';
import type { RawInvoice } from '@/shared/lib/document-ai/invoice-schema';
import type { SupplierSelectItem } from '../list/actions.server';
import {
  buildReading,
  initialValuesFromReading,
  isReadInvoice,
  manualReading,
  mergeExchangeNote,
  withCreatedSuppliers,
} from './reading-form';

const file = new File(['x'], 'factura.pdf', { type: 'application/pdf' });
const supplier = (id: string, taxId: string): SupplierSelectItem => ({
  id,
  code: id,
  businessName: id,
  tradeName: null,
  taxId,
  taxCondition: 'RESPONSABLE_INSCRIPTO',
});
const build = (raw: Partial<RawInvoice> = {}, suppliers: SupplierSelectItem[] = []) =>
  buildReading(
    file,
    { reading: normalizeInvoice({ ...validRaw, ...raw }), companyTaxId: null, duplicate: null },
    suppliers,
    []
  );

describe('buildReading', () => {
  it('conserva el archivo original y el total impreso', () => {
    expect(build()).toMatchObject({ file, printedTotal: 1240, foreignCurrency: null });
  });

  it('propone la condición fiscal del proveedor solo si estaba impresa', () => {
    expect(build().newSupplier?.taxCondition).toBe('RESPONSABLE_INSCRIPTO');
    const issuer = { ...validRaw.issuer, taxCondition: 'UNKNOWN' as const };
    expect(build({ issuer }).newSupplier).toMatchObject({
      businessName: 'Proveedor de Prueba SA',
      taxId: '30-11111111-8',
      taxCondition: null,
    });
  });

  it('avisa si la moneda no es segura', () => {
    expect(build({ currency: 'UNKNOWN' }).notices[0]).toContain('en pesos');
    expect(build().notices).toEqual([]);
  });

  it('convierte con el tipo de cambio del usuario y reconoce al proveedor recién creado', () => {
    const reading = build({ currency: 'USD' });
    expect(reading).toMatchObject({
      needsExchangeRate: true,
      printedTotal: null,
      foreignCurrency: 'dólares',
    });
    const converted = reading.convert(1000, [supplier('nuevo', '30-11111111-8')]);
    expect(converted).toMatchObject({
      needsExchangeRate: false,
      printedTotal: 1240000,
      newSupplier: null,
    });
    expect(converted.values).toMatchObject({ supplierId: 'nuevo', printedTotal: '1240000' });
  });
});

describe('tipo de cambio usado', () => {
  it('distingue el leído del archivo del que cargó el usuario', () => {
    expect(build().exchangeRate).toBeNull();
    expect(build({ currency: 'USD' }).exchangeRate).toBeNull();
    const read = build({ currency: 'USD', exchangeRate: '1.000,50' });
    expect(read).toMatchObject({
      needsExchangeRate: false,
      foreignCurrency: 'dólares',
      exchangeRate: { value: 1000.5, isFromFile: true },
    });
    expect(read.convert(1200, []).exchangeRate).toEqual({ value: 1200, isFromFile: false });
  });
});

describe('isReadInvoice', () => {
  const read = { supplierId: 's1', voucherType: 'FACTURA_A', pointOfSale: '0003', number: '00000123' };

  it('es la leída aunque el punto de venta tenga otro largo', () => {
    expect(isReadInvoice(read, { ...read, pointOfSale: '00003' })).toBe(true);
    expect(isReadInvoice({ ...read, supplierId: undefined }, { ...read, supplierId: '' })).toBe(true);
  });

  it.each([
    ['proveedor', { supplierId: 's2' }],
    ['tipo', { voucherType: 'FACTURA_B' }],
    ['punto de venta', { pointOfSale: '0004' }],
    ['número', { number: '00000124' }],
  ])('deja de serlo si cambia %s', (_campo, change) => {
    expect(isReadInvoice(read, { ...read, ...change })).toBe(false);
  });
});

describe('initialValuesFromReading', () => {
  it('deja vacío lo que no se leyó, sin valores por defecto', () => {
    const { values } = build({ letter: 'OTHER', issueDate: '', number: '' });
    const initial = initialValuesFromReading(values ?? {});
    expect(initial).toMatchObject({ voucherType: '', number: '', supplierId: '' });
    expect(initial.issueDate).toBeUndefined();
  });

  it('la carga a mano con archivo no trae valores leídos', () => {
    expect(manualReading(file)).toMatchObject({ file, values: null, review: [] });
  });
});

describe('mergeExchangeNote', () => {
  it('agrega la nota sin pisar lo escrito y la reemplaza si cambia el tipo de cambio', () => {
    expect(mergeExchangeNote('', undefined, 'TC 1000')).toBe('TC 1000');
    expect(mergeExchangeNote('Obra Sur', undefined, 'TC 1000')).toBe('Obra Sur\nTC 1000');
    expect(mergeExchangeNote('Obra Sur\nTC 1000', 'TC 1000', 'TC 1200')).toBe('Obra Sur\nTC 1200');
    expect(mergeExchangeNote('Obra Sur', undefined, undefined)).toBe('Obra Sur');
  });
});

describe('withCreatedSuppliers', () => {
  it('no repite un proveedor creado que ya vino en la lista', () => {
    const [a, b] = [supplier('a', '1'), supplier('b', '2')];
    expect(withCreatedSuppliers([a], [b])).toEqual([a, b]);
    expect(withCreatedSuppliers([a, b], [b])).toEqual([a, b]);
  });
});
