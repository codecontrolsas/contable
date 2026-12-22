import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';
import { describe, expect, it } from 'vitest';
import type { ProductSelectItem, SupplierSelectItem } from '../list/actions.server';
import { formAmounts } from './form-amounts';
import { purchaseFormFromReading } from './from-reading';
import { purchaseInvoiceFormSchema } from './validators';

const COMPANY = '30111111118';

const supplier: SupplierSelectItem = {
  id: 's1',
  code: 'PROV-1',
  businessName: 'Proveedor de Prueba SA',
  tradeName: null,
  taxId: '30-44444444-0',
  taxCondition: 'RESPONSABLE_INSCRIPTO',
};

const product = (
  id: string,
  code: string,
  name: string,
  supplierCodes: Record<string, string> = {}
): ProductSelectItem => ({
  id,
  code,
  name,
  description: null,
  unitOfMeasure: 'UN',
  costPrice: 1,
  vatRate: 21,
  trackStock: true,
  supplierIds: Object.keys(supplierCodes),
  productSuppliers: Object.entries(supplierCodes).map(([supplierId, supplierCode]) => ({
    supplierId,
    supplierCode,
    supplierPrice: null,
  })),
});

type ReadLine = ReadInvoice['lines'][number];
type ReadPerception = ReadInvoice['perceptions'][number];

const issuer: ReadInvoice['issuer'] = {
  name: 'Proveedor de Prueba SA',
  taxId: '30444444440',
  taxCondition: 'RESPONSABLE_INSCRIPTO',
};

const line = (overrides: Partial<ReadLine> = {}): ReadLine => ({
  code: null,
  description: 'Tornillo',
  quantity: 2,
  unitPrice: 500,
  subtotal: 1000,
  vatRate: 21,
  lineType: 'TAXED',
  doubtful: false,
  ...overrides,
});

const perception = (overrides: Partial<ReadPerception> = {}): ReadPerception => ({
  type: 'IIBB',
  description: 'Percepción IIBB Mendoza',
  jurisdiction: 'Mendoza',
  rate: 3,
  baseAmount: 1000,
  amount: 30,
  ...overrides,
});

const facturaA: ReadInvoice = {
  voucherType: 'FACTURA_A',
  pointOfSale: '0001',
  number: '00001234',
  issueDate: '2026-03-05',
  dueDate: '2026-04-04',
  caeExpiryDate: '2026-03-15',
  cae: '71234567890123',
  currency: 'ARS',
  exchangeRate: null,
  issuer,
  recipient: { name: 'Empresa de Prueba SRL', taxId: COMPANY, taxCondition: null },
  lines: [line()],
  perceptions: [perception()],
  total: 1240,
  doubtful: [],
};
const facturaB: ReadInvoice = {
  ...facturaA,
  voucherType: 'FACTURA_B',
  lines: [line({ vatRate: 21 }), line({ vatRate: null }), line({ lineType: 'EXEMPT' })],
};
const ganancias = perception({
  type: 'OTHER',
  description: 'Percepción Ganancias',
  jurisdiction: null,
  amount: 50,
});
const conGanancias: ReadInvoice = {
  ...facturaA,
  perceptions: [perception(), ganancias],
  total: 1290,
};
const enDolares: ReadInvoice = {
  ...facturaA,
  currency: 'USD',
  lines: [line({ quantity: 1, unitPrice: 100, subtotal: 100 })],
  perceptions: [perception({ baseAmount: 100, amount: 3 })],
  total: 124,
};
const dosProductosMismoNombre: ReadInvoice = {
  ...facturaA,
  lines: [line({ description: 'Tuerca' })],
};

type Context = Parameters<typeof purchaseFormFromReading>[1];

const map = (reading: ReadInvoice, ctx: Partial<Context> = {}) =>
  purchaseFormFromReading(reading, {
    companyTaxId: '30-11111111-8',
    suppliers: [supplier],
    products: [
      product('p1', 'ART-1', 'Tornillo', { s1: 'PT-9', s2: 'OTRO-9' }),
      product('p2', 'ART-2', 'Tuerca'),
      product('p3', 'ART-3', 'tuerca '),
    ],
    ...ctx,
  });

const withLines = (...lines: ReadLine[]) => map({ ...facturaA, lines });

describe('purchaseFormFromReading: cabecera', () => {
  it('traduce una Factura A completa sin nada para revisar', () => {
    const result = map(facturaA);
    expect(result.values).toMatchObject({
      supplierId: 's1',
      voucherType: 'FACTURA_A',
      printedTotal: '1240',
      perceptions: [{ type: 'IIBB', amount: '30' }],
    });
    expect(result.values).toMatchObject({
      pointOfSale: '0001',
      number: '00001234',
      cae: '71234567890123',
      lines: [
        { productId: 'p1', quantity: '2', unitCost: '500', vatRate: '21', printedSubtotal: '1000' },
      ],
    });
    expect(result).toMatchObject({
      review: [],
      lineReview: [],
      notices: [],
      newSupplier: null,
      wrongCompany: null,
      needsExchangeRate: false,
    });
  });

  it('una Factura A completa cumple el esquema del formulario y da el total impreso', () => {
    const { values } = map(conGanancias, {
      suppliers: [{ ...supplier, id: '7f0c2a52-6a57-4d0e-9d0f-3f1f5b1f0a01' }],
      products: [product('7f0c2a52-6a57-4d0e-9d0f-3f1f5b1f0a02', 'ART-1', 'Tornillo')],
    });
    expect(purchaseInvoiceFormSchema.safeParse(values).error).toBeUndefined();
    expect(formAmounts(values).total).toBe(1290);
    // Sin el ajuste al total impreso también cierra.
    expect(formAmounts({ ...values, printedTotal: undefined }).total).toBe(1290);
  });

  it('fija las fechas en la medianoche de Argentina', () => {
    const { values } = map(facturaA);
    expect(values.issueDate?.toISOString()).toBe('2026-03-05T03:00:00.000Z');
    expect(values.dueDate?.toISOString()).toBe('2026-04-04T03:00:00.000Z');
  });

  it('pide revisar los obligatorios vacíos, y los opcionales solo si son dudosos', () => {
    const empty: ReadInvoice = {
      ...facturaA,
      issuer: { ...issuer, taxId: null },
      voucherType: null,
      number: null,
      issueDate: null,
      dueDate: null,
      cae: null,
      total: null,
    };
    const result = map(empty);
    expect([...result.review].sort()).toEqual([
      'issueDate',
      'number',
      'supplier',
      'total',
      'voucherType',
    ]);
    expect(result.newSupplier).toBeNull();
    expect(result.values.printedTotal).toBeUndefined();
    expect(map({ ...empty, doubtful: ['dueDate', 'total'] }).review).toHaveLength(6);
    expect(map({ ...facturaA, pointOfSale: null }).review).toEqual(['number']);
  });

  it('deja vacío un tipo de comprobante que el formulario no ofrece', () => {
    const result = map({ ...facturaA, voucherType: 'RECIBO' });
    expect(result.values.voucherType).toBeUndefined();
    expect(result.review).toEqual(['voucherType']);
  });

  it('un total negativo no se carga', () => {
    const result = map({ ...facturaA, total: -1240 });
    expect(result.values.printedTotal).toBeUndefined();
    expect(result.review).toEqual(['total']);
  });
});

describe('purchaseFormFromReading: proveedor y empresa', () => {
  it('propone crear el proveedor si el CUIT no está cargado', () => {
    expect(map({ ...facturaA, issuer: { ...issuer, taxId: '30222222229' } })).toMatchObject({
      newSupplier: { taxId: '30222222229' },
      review: expect.arrayContaining(['supplier']),
    });
  });

  it('deduce la condición fiscal por la letra solo si no se leyó', () => {
    const unknown = { name: null, taxId: '30222222229', taxCondition: null };
    const conditionFor = (voucherType: ReadInvoice['voucherType'], from = {}) =>
      map({ ...facturaA, voucherType, issuer: { ...unknown, ...from } }).newSupplier;
    expect(conditionFor('NOTA_CREDITO_C')).toEqual({
      businessName: '',
      taxId: '30222222229',
      taxCondition: 'MONOTRIBUTISTA',
    });
    expect(conditionFor('FACTURA_B')?.taxCondition).toBe('RESPONSABLE_INSCRIPTO');
    expect(conditionFor('FACTURA_C', { taxCondition: 'EXENTO' })?.taxCondition).toBe('EXENTO');
  });

  it('avisa si la factura es de otra empresa', () => {
    const issuedByUs = map({ ...facturaA, issuer: { ...issuer, taxId: COMPANY } });
    expect(issuedByUs.wrongCompany).toBe('ISSUED_BY_US');
    expect(issuedByUs.newSupplier).toBeNull();
    const other = { ...facturaA, recipient: { name: null, taxId: '30222222229', taxCondition: null } };
    expect(map(other).wrongCompany).toBe('OTHER_RECIPIENT');
    expect(map({ ...facturaA, recipient: { name: null, taxId: null, taxCondition: null } }).wrongCompany).toBeNull();
    expect(map(other, { companyTaxId: null }).wrongCompany).toBeNull();
  });
});

describe('purchaseFormFromReading: líneas', () => {
  it.each([
    ['el nombre', { description: ' TORNILLO ' }, 'p1'],
    ['el código', { code: 'art-1', description: 'x' }, 'p1'],
    ['el código del proveedor', { code: 'pt-9', description: 'x' }, 'p1'],
    ['el código que usa otro proveedor', { code: 'OTRO-9', description: 'x' }, undefined],
    ['una parte del nombre', { description: 'Tornillo largo' }, undefined],
  ])('busca el producto por %s', (_name, overrides, productId) => {
    expect(withLines(line(overrides)).values.lines?.[0].productId).toBe(productId);
  });

  it('no elige entre dos productos que coinciden', () => {
    expect(map(dosProductosMismoNombre).values.lines?.[0].productId).toBeUndefined();
  });

  it('sin alícuota en las letras B y C, y conserva el tipo de línea', () => {
    expect(map(facturaB).values.lines?.every((l) => l.vatRate === '0')).toBe(true);
    expect(map(facturaB).values.lines?.map((l) => l.lineType)).toEqual([
      'TAXED',
      'TAXED',
      'EXEMPT',
    ]);
    expect(map(facturaB).lineReview).toEqual([]);
    const facturaC = map({ ...facturaB, voucherType: 'FACTURA_C' });
    expect(facturaC.values.lines?.every((l) => l.vatRate === '0')).toBe(true);
  });

  it('una alícuota que falta o que no existe queda vacía y para revisar', () => {
    const result = withLines(
      line({ vatRate: null }),
      line({ vatRate: 19 }),
      line({ vatRate: 10.5 }),
      line({ vatRate: null, lineType: 'EXEMPT' })
    );
    expect(result.values.lines?.map((l) => l.vatRate)).toEqual(['', '', '10.5', '0']);
    expect(result.lineReview).toEqual([0, 1]);
  });

  it('el importe impreso manda cuando el costo con dos decimales no lo reproduce', () => {
    const { values, lineReview } = withLines(
      line({ quantity: 3, unitPrice: 33.33, subtotal: 100 })
    );
    expect(values.lines?.[0]).toMatchObject({
      quantity: '3',
      unitCost: '33.33',
      printedSubtotal: '100',
    });
    expect(formAmounts({ lines: values.lines }).subtotal).toBe(100);
    expect(lineReview).toEqual([]);
  });

  it('completa lo que falta y lo marca', () => {
    const result = withLines(
      line({ quantity: null }),
      line({ subtotal: null }),
      line({ unitPrice: null }),
      line({ unitPrice: null, subtotal: null }),
      line({ quantity: null, subtotal: null }),
      line({ doubtful: true })
    );
    expect(result.values.lines).toMatchObject([
      { quantity: '1', unitCost: '1000' },
      { quantity: '2', unitCost: '500', printedSubtotal: '1000' },
      { quantity: '2', unitCost: '500' },
      { quantity: '2', unitCost: '0' },
      { quantity: '1', unitCost: '500' },
      { quantity: '2', unitCost: '500' },
    ]);
    expect(result.values.lines?.[3].printedSubtotal).toBeUndefined();
    expect(result.lineReview).toEqual([0, 3, 4, 5]);
    expect(result.notices).toEqual([expect.stringContaining('línea 4')]);
  });

  it('redondea la cantidad a tres decimales y marca la línea si cambió', () => {
    const result = withLines(
      line({ quantity: 1.2345, unitPrice: null }),
      line({ quantity: 1.234, unitPrice: null }),
      line({ quantity: 0, subtotal: 1000 })
    );
    expect(result.values.lines?.map((l) => l.quantity)).toEqual(['1.235', '1.234', '1']);
    expect(result.lineReview).toEqual([0, 2]);
  });

  it.each([
    ['difiere en más del 1%', { subtotal: 989 }, [0]],
    ['difiere en el 1% justo', { quantity: 1, unitPrice: 101, subtotal: 100 }, []],
    ['es cero', { subtotal: 0 }, [0]],
    ['difiere en un centavo', { quantity: 1, unitPrice: 0.11, subtotal: 0.1 }, []],
    ['difiere en más de un centavo', { quantity: 1, unitPrice: 0.12, subtotal: 0.1 }, [0]],
  ])('compara cantidad × precio con el importe: %s', (_name, overrides, lineReview) => {
    const result = withLines(line(overrides));
    expect(result.lineReview).toEqual(lineReview);
    expect(result.values.lines?.[0].printedSubtotal).toBe(String(overrides.subtotal));
  });

  it('marca la línea si el producto coincidió solo por el código interno', () => {
    const result = withLines(
      line({ code: 'ART-1', description: 'x' }),
      line({ code: 'ART-1', description: 'Tornillo' }),
      line({ code: 'PT-9', description: 'x' })
    );
    expect(result.values.lines?.map((l) => l.productId)).toEqual(['p1', 'p1', 'p1']);
    expect(result.lineReview).toEqual([0]);
  });

  it('marca una línea exenta o no gravada que se leyó con alícuota', () => {
    const lines = [
      line({ lineType: 'EXEMPT', vatRate: 21 }),
      line({ lineType: 'NON_TAXED', vatRate: 10.5 }),
      line({ lineType: 'EXEMPT', vatRate: 0 }),
    ];
    const result = withLines(...lines);
    expect(result.values.lines).toMatchObject([
      { lineType: 'EXEMPT', vatRate: '0' },
      { lineType: 'NON_TAXED', vatRate: '0' },
      { lineType: 'EXEMPT', vatRate: '0' },
    ]);
    expect(result.lineReview).toEqual([0, 1]);
    expect(map({ ...facturaB, lines }).lineReview).toEqual([]);
  });

  it('avisa si no se leyó ninguna línea', () => {
    expect(withLines()).toMatchObject({
      values: { lines: [] },
      notices: [expect.stringContaining('líneas')],
    });
  });
});

describe('purchaseFormFromReading: descuentos', () => {
  const discount = (subtotal: number, overrides: Partial<ReadLine> = {}) =>
    line({ description: 'Bonificación', quantity: 1, unitPrice: subtotal, subtotal, ...overrides });

  it('reparte el descuento entre las líneas gravadas sin perder centavos', () => {
    const result = withLines(
      line({ quantity: 1, unitPrice: 100, subtotal: 100 }),
      line({ lineType: 'EXEMPT', vatRate: null, quantity: 1, subtotal: 500 }),
      discount(-100),
      line({ quantity: 1, unitPrice: 100, subtotal: 100 }),
      line({ quantity: 1, unitPrice: 100, subtotal: 100, doubtful: true })
    );
    expect(result.values.lines?.map((l) => l.printedSubtotal)).toEqual([
      '66.67',
      '500',
      '66.66',
      '66.67',
    ]);
    expect(formAmounts({ lines: result.values.lines })).toMatchObject({
      netTaxed: 200,
      netExempt: 500,
    });
    expect(result.lineReview).toEqual([3]); // índice en el formulario, ya sin el descuento
    expect(result.notices).toEqual([expect.stringMatching(/Bonificación.*100,00/)]);
  });

  it('un descuento dudoso marca las líneas entre las que se repartió', () => {
    const result = withLines(
      line(),
      line({ lineType: 'EXEMPT', vatRate: null }),
      discount(-100, { doubtful: true }),
      line()
    );
    expect(result.lineReview).toEqual([0, 2]);
  });

  it.each([
    [false, []],
    [true, [0, 1]],
  ])(
    'en un descuento es normal que falten datos: solo cuenta si es dudoso (%s)',
    (doubtful, lineReview) => {
      const incomplete = { quantity: null, unitPrice: null, vatRate: null, doubtful };
      // El código coincide con uno interno: en un descuento tampoco cuenta.
      const result = withLines(line(), line(), discount(-100, { ...incomplete, code: 'ART-2' }));
      expect(result.values.lines?.map((l) => l.printedSubtotal)).toEqual(['950', '950']);
      expect(result.lineReview).toEqual(lineReview);
    }
  );

  it.each(['FACTURA_B', 'FACTURA_C'] as const)(
    'en %s se reparte entre todas las líneas',
    (type) => {
      const lines = [line(), line({ lineType: 'NON_TAXED', vatRate: null }), discount(-100)];
      const result = map({ ...facturaA, voucherType: type, lines });
      expect(result.values.lines?.map((l) => l.printedSubtotal)).toEqual(['950', '950']);
      expect(result.notices).toEqual([expect.stringMatching(/Repartimos.*entre las líneas\.$/)]);
      const tooBig = map({ ...facturaA, voucherType: type, lines: [line(), discount(-2000)] });
      expect(tooBig.notices).toEqual([expect.stringMatching(/No cargamos.*no hay líneas que lo/)]);
    }
  );

  it('un descuento sin línea que lo absorba queda afuera, con aviso', () => {
    for (const lines of [
      [line({ lineType: 'EXEMPT' }), discount(-100)],
      [line({ subtotal: 50 }), discount(-100)],
    ]) {
      const result = withLines(...lines);
      expect(result.values.lines).toHaveLength(1);
      expect(result.values.lines?.[0].printedSubtotal).toBe(String(lines[0].subtotal));
      expect(result.notices).toEqual([expect.stringMatching(/No cargamos.*Bonificación.*100,00/)]);
    }
  });

  it('reconoce el descuento por cantidad × precio si no trae importe', () => {
    const result = withLines(line(), discount(-100, { subtotal: null }));
    expect(result.values.lines).toMatchObject([{ quantity: '2', unitCost: '450' }]);
  });
});

describe('purchaseFormFromReading: percepciones', () => {
  const withPerceptions = (...perceptions: ReadPerception[]) => map({ ...facturaA, perceptions });

  it('una percepción de otro tipo se carga como línea no gravada, con aviso', () => {
    const result = map(conGanancias);
    expect(result.values.lines?.at(-1)).toMatchObject({ lineType: 'NON_TAXED', unitCost: '50' });
    expect(result.values.lines?.at(-1)).toMatchObject({
      description: 'Percepción Ganancias',
      vatRate: '0',
    });
    expect(result.values.perceptions).toHaveLength(1);
    expect(result.notices).toEqual([expect.stringContaining('Percepción Ganancias')]);
  });

  it.each(['IIBB', 'OTHER'] as const)('sin importe, la de tipo %s no se carga', (type) => {
    const result = withPerceptions(perception({ type, amount: null, description: 'Percepción X' }));
    expect(result.values.perceptions).toEqual([]);
    expect(result.values.lines).toHaveLength(1);
    expect(result.review).toEqual(['perceptions']);
    expect(result.notices).toEqual([expect.stringContaining('Percepción X')]);
  });

  it('la línea de otro tributo se marca si las percepciones son dudosas', () => {
    expect(map(conGanancias).lineReview).toEqual([]);
    expect(map({ ...conGanancias, doubtful: ['perceptions'] }).lineReview).toEqual([1]);
  });

  it.each(['IIBB', 'OTHER'] as const)('importe cero con alícuota y base (%s): avisa', (type) => {
    const result = withPerceptions(perception({ type, amount: 0, description: 'Percepción X' }));
    expect(result.values.perceptions).toEqual([]);
    expect(result.values.lines).toHaveLength(1);
    expect(result.review).toEqual(['perceptions']);
    expect(result.notices).toEqual([expect.stringContaining('Percepción X')]);
  });

  it('una percepción en cero sin alícuota o sin base se ignora', () => {
    const result = withPerceptions(
      perception({ amount: 0, rate: 0 }),
      perception({ amount: 0, baseAmount: null })
    );
    expect(result).toMatchObject({ values: { perceptions: [] }, review: [], notices: [] });
  });

  it('completa con cero la alícuota o la base que falta, y lo marca', () => {
    const result = withPerceptions(perception({ rate: null }), perception({ baseAmount: null }));
    expect(result.values.perceptions).toMatchObject([
      { rate: '0', baseAmount: '1000', amount: '30' },
      { rate: '3', baseAmount: '0', amount: '30' },
    ]);
    expect(result.review).toEqual(['perceptions']);
  });
});

describe('purchaseFormFromReading: moneda', () => {
  it.each(['USD', 'OTHER'] as const)('en %s sin tipo de cambio no carga importes', (currency) => {
    const result = map({ ...enDolares, currency });
    expect(result.needsExchangeRate).toBe(true);
    expect(result.values).toMatchObject({
      supplierId: 's1',
      voucherType: 'FACTURA_A',
      number: '00001234',
    });
    expect(result.values.issueDate).toBeInstanceOf(Date);
    expect(result.values).not.toHaveProperty('lines');
    expect(result.values).not.toHaveProperty('perceptions');
    expect(result.values).not.toHaveProperty('printedTotal');
    expect(result.review).toEqual([]);
  });

  it('convierte todos los importes y lo anota en Observaciones', () => {
    expect(map(enDolares).needsExchangeRate).toBe(true);
    expect(map(enDolares, { exchangeRate: 1000 }).values.lines?.[0].unitCost).toBe('100000');
    const result = map(enDolares, { exchangeRate: 1050 });
    expect(result.needsExchangeRate).toBe(false);
    expect(result.values).toMatchObject({
      lines: [{ quantity: '1', unitCost: '105000', printedSubtotal: '105000' }],
      perceptions: [{ rate: '3', baseAmount: '105000', amount: '3150' }],
      printedTotal: '130200',
      notes: 'Factura en USD, tipo de cambio 1.050',
    });
    expect(formAmounts(result.values).total).toBe(130200);
  });

  it('usa el tipo de cambio leído, salvo que el usuario cargue otro', () => {
    const reading = { ...enDolares, exchangeRate: 1000 };
    expect(map(reading).values.printedTotal).toBe('124000');
    expect(map(reading, { exchangeRate: 1100 }).values.printedTotal).toBe('136400');
    expect(map({ ...enDolares, exchangeRate: 0 }).needsExchangeRate).toBe(true);
  });

  it('sin moneda leída toma pesos y pide revisarla', () => {
    const result = map({ ...facturaA, currency: null });
    expect(result.review).toEqual(['currency']);
    expect(result.values.printedTotal).toBe('1240');
    expect(result.values.notes).toBeUndefined();
  });
});

describe('purchaseFormFromReading: notas de crédito', () => {
  const notaCredito: ReadInvoice = {
    ...facturaA,
    voucherType: 'NOTA_CREDITO_A',
    lines: [line({ unitPrice: -500, subtotal: -1000 }), line({ description: 'Tuerca', quantity: -1, unitPrice: 200, subtotal: -200 })],
    perceptions: [perception({ baseAmount: -1200, amount: -36 })],
    total: -1488,
  };

  it('con todas las líneas en negativo carga los importes en positivo', () => {
    const result = map(notaCredito);
    expect(result.values).toMatchObject({
      voucherType: 'NOTA_CREDITO_A',
      lines: [
        { quantity: '2', unitCost: '500', printedSubtotal: '1000' },
        { quantity: '1', unitCost: '200', printedSubtotal: '200' },
      ],
      perceptions: [{ type: 'IIBB', baseAmount: '1200', amount: '36' }],
      printedTotal: '1488',
    });
    expect(result.review).toEqual([]);
    expect(result.lineReview).toEqual([]);
    expect(formAmounts(result.values).total).toBe(1488);
  });

  it('una nota de crédito con líneas positivas y negativas reparte el descuento como siempre', () => {
    const result = map({
      ...facturaA,
      voucherType: 'NOTA_CREDITO_A',
      lines: [line(), line({ description: 'Bonificación', quantity: 1, unitPrice: -100, subtotal: -100 })],
    });
    expect(result.values.lines).toMatchObject([{ printedSubtotal: '900' }]);
    expect(result.notices[0]).toMatch(/Repartimos el descuento/);
  });

  it('en una factura las líneas negativas siguen siendo descuentos', () => {
    const result = map({ ...facturaA, lines: [line({ unitPrice: -500, subtotal: -1000 })], total: -1240 });
    expect(result.values.lines).toEqual([]);
    expect(result.values.printedTotal).toBeUndefined();
    expect(result.review).toContain('total');
  });
});

describe('purchaseFormFromReading: jurisdicción de IIBB', () => {
  const jurisdictionOf = (jurisdiction: string | null, type: ReadPerception['type'] = 'IIBB') =>
    map({ ...facturaA, perceptions: [perception({ type, jurisdiction })] }).values.perceptions?.[0]
      .jurisdiction;

  it.each([
    ['BUENOS AIRES', 'Buenos Aires'],
    ['Provincia de Buenos Aires', 'Buenos Aires'],
    ['Pcia. de Córdoba', 'Córdoba'],
    ['cordoba', 'Córdoba'],
    ['Prov. de Entre Rios', 'Entre Ríos'],
    ['Provincia del Neuquen', 'Neuquén'],
    ['  tucuman ', 'Tucumán'],
    ['CABA', 'CABA'],
    ['C.A.B.A.', 'CABA'],
    ['Ciudad Autónoma de Buenos Aires', 'CABA'],
    ['Capital Federal', 'CABA'],
    ['Santiago del Estero', 'Santiago del Estero'],
  ])('"%s" es %s', (read, expected) => expect(jurisdictionOf(read)).toBe(expected));

  it('si no coincide con ninguna, queda el texto leído', () => {
    expect(jurisdictionOf('Rosario')).toBe('Rosario');
    expect(jurisdictionOf(null)).toBeUndefined();
  });

  it('una municipal conserva el municipio leído', () =>
    expect(jurisdictionOf('CORDOBA', 'MUNICIPAL')).toBe('CORDOBA'));
});
