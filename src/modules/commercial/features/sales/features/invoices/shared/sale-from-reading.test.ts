import { describe, expect, it } from 'vitest';
import type { ReadInvoice } from '@/shared/lib/document-ai/normalize';
import { computeInvoiceAmounts } from './invoice-calculations';
import { saleFormFromReading } from './sale-from-reading';
import type { SaleProductItem } from './sale-from-reading';

const COMPANY = '30715551234';
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const POS_ID = '22222222-2222-4222-8222-222222222222';
const PRODUCT_ID = '33333333-3333-4333-8333-333333333333';

const product = (over: Partial<SaleProductItem> = {}): SaleProductItem => ({
  id: PRODUCT_ID,
  code: 'DISC-1',
  name: 'Disco de corte',
  description: null,
  unitOfMeasure: 'UNIT',
  salePrice: 1000,
  salePriceWithTax: 1210,
  vatRate: 21,
  trackStock: false,
  ...over,
} as SaleProductItem);

const ctx = (over: Partial<Parameters<typeof saleFormFromReading>[1]> = {}) => ({
  companyTaxId: '30-71555123-4',
  customers: [{ id: CUSTOMER_ID, name: 'Acme SA', taxId: '30-54668997-9', email: null }],
  pointsOfSale: [{ id: POS_ID, number: 3, afipEnabled: true }],
  products: [product()],
  ...over,
});

const read = (over: Partial<ReadInvoice> = {}): ReadInvoice => ({
  voucherType: 'FACTURA_A',
  pointOfSale: '00003',
  number: '00001234',
  issueDate: '2026-12-10',
  dueDate: '2026-12-20',
  caeExpiryDate: '2026-12-20',
  cae: '74123456789012',
  currency: 'ARS',
  exchangeRate: null,
  issuer: { name: 'Mi Empresa', taxId: COMPANY, taxCondition: 'RESPONSABLE_INSCRIPTO' },
  recipient: { name: 'Acme SA', taxId: '30546689979', taxCondition: 'RESPONSABLE_INSCRIPTO' },
  lines: [
    {
      code: 'DISC-1',
      description: 'Disco de corte',
      quantity: 2,
      unitPrice: 1000,
      subtotal: 2000,
      vatRate: 21,
      lineType: 'TAXED',
      doubtful: false,
    },
  ],
  perceptions: [],
  total: 2420,
  doubtful: [],
  ...over,
});

const line = (over: Partial<ReadInvoice['lines'][number]> = {}) => ({ ...read().lines[0], ...over });

describe('saleFormFromReading', () => {
  it('una Factura A completa da todos los valores, sin bloqueos', () => {
    const result = saleFormFromReading(read(), ctx());
    expect(result.values).toMatchObject({
      customerId: CUSTOMER_ID,
      pointOfSaleId: POS_ID,
      voucherType: 'FACTURA_A',
      currency: 'ARS',
      lines: [
        { productId: PRODUCT_ID, description: 'Disco de corte', quantity: '2', unitPrice: '1000', vatRate: '21' },
      ],
    });
    expect(result.issued).toMatchObject({ number: '1234', cae: '74123456789012' });
    expect(result.issued.caeExpiryDate).toBeInstanceOf(Date);
    expect(result.blockers).toEqual([]);
    expect(result.review).toEqual([]);
    expect(result.lineReview).toEqual([]);
    expect(result.newCustomer).toBeNull();
    expect(result.missingPointOfSale).toBeNull();
    expect(result.wrongCompany).toBeNull();
    expect(result.printedTotal).toBe(2420);
  });

  it('una Factura B de un producto existente usa su IVA y marca la línea', () => {
    const result = saleFormFromReading(
      read({ voucherType: 'FACTURA_B', lines: [line({ vatRate: null })] }),
      ctx({ products: [product({ vatRate: 10.5 })] })
    );
    expect(result.values.lines?.[0]).toMatchObject({ productId: PRODUCT_ID, vatRate: '10.5', unitPrice: '1000' });
    expect(result.lineReview).toEqual([0]);
  });

  it('una Factura B sin producto asume 21 y marca la línea', () => {
    const result = saleFormFromReading(read({ voucherType: 'FACTURA_B' }), ctx({ products: [] }));
    expect(result.values.lines?.[0]).toMatchObject({ productId: '', vatRate: '21' });
    expect(result.lineReview).toEqual([0]);
  });

  it('una Factura C lleva IVA 0', () => {
    const result = saleFormFromReading(read({ voucherType: 'FACTURA_C' }), ctx());
    expect(result.values.lines?.[0].vatRate).toBe('0');
  });

  it('en una A, una alícuota inexistente queda vacía y marca la línea', () => {
    const result = saleFormFromReading(read({ lines: [line({ vatRate: 19 })] }), ctx());
    expect(result.values.lines?.[0].vatRate).toBe('');
    expect(result.lineReview).toEqual([0]);
  });

  it('una cantidad no leída queda vacía y marca la línea', () => {
    const result = saleFormFromReading(read({ lines: [line({ quantity: null })] }), ctx());
    expect(result.values.lines?.[0].quantity).toBe('');
    expect(result.lineReview).toEqual([0]);
  });

  it('una nota de crédito con importes negativos carga cantidades y precios positivos', () => {
    const result = saleFormFromReading(
      read({
        voucherType: 'NOTA_CREDITO_A',
        lines: [line({ quantity: -2, unitPrice: -1000, subtotal: -2000 })],
        total: -2420,
      }),
      ctx()
    );
    expect(result.values.lines?.[0]).toMatchObject({ quantity: '2', unitPrice: '1000' });
    expect(result.values.globalDiscountAmount).toBeUndefined();
    expect(result.printedTotal).toBe(2420);
  });

  it('encuentra al cliente comparando solo dígitos del CUIT', () => {
    expect(saleFormFromReading(read(), ctx()).values.customerId).toBe(CUSTOMER_ID);
  });

  it('un cliente inexistente propone crearlo, como responsable inscripto en una A sin condición', () => {
    const result = saleFormFromReading(
      read({ recipient: { name: 'Nuevo SRL', taxId: '30711111118', taxCondition: null } }),
      ctx()
    );
    expect(result.values.customerId).toBe('');
    expect(result.review).toContain('customer');
    expect(result.newCustomer).toEqual({
      name: 'Nuevo SRL',
      taxId: '30711111118',
      taxCondition: 'RESPONSABLE_INSCRIPTO',
    });
  });

  it('un cliente nuevo en una B o C sin condición leída queda sin condición; NO_RESPONSABLE también', () => {
    const recipient = { name: 'Juan', taxId: '20111111112', taxCondition: null };
    expect(
      saleFormFromReading(read({ voucherType: 'FACTURA_B', recipient }), ctx()).newCustomer?.taxCondition
    ).toBeNull();
    expect(
      saleFormFromReading(
        read({ recipient: { ...recipient, taxCondition: 'NO_RESPONSABLE' } }),
        ctx()
      ).newCustomer?.taxCondition
    ).toBeNull();
    expect(
      saleFormFromReading(
        read({ recipient: { ...recipient, taxCondition: 'MONOTRIBUTISTA' } }),
        ctx()
      ).newCustomer?.taxCondition
    ).toBe('MONOTRIBUTISTA');
  });

  it('el punto de venta "00003" se encuentra entre los activos', () => {
    const result = saleFormFromReading(read(), ctx());
    expect(result.values.pointOfSaleId).toBe(POS_ID);
  });

  it('un punto de venta que no existe o pasa de 9999 se avisa con el número leído', () => {
    const result = saleFormFromReading(read({ pointOfSale: '10003' }), ctx());
    expect(result.values.pointOfSaleId).toBe('');
    expect(result.missingPointOfSale).toBe('10003');
    expect(result.review).toContain('number');
    expect(saleFormFromReading(read({ pointOfSale: '00007' }), ctx()).missingPointOfSale).toBe('00007');
  });

  it('una línea con bonificación carga el descuento de la línea, la marca y da el total impreso', () => {
    // 2 × 1000 con 10 % de bonificación: subtotal 1800, IVA 378, total 2178.
    const result = saleFormFromReading(
      read({ lines: [line({ quantity: 2, unitPrice: 1000, subtotal: 1800 })], total: 2178 }),
      ctx()
    );
    const formLine = result.values.lines?.[0];
    expect(formLine).toMatchObject({ quantity: '2', unitPrice: '1000', discountAmount: '200' });
    expect(result.lineReview).toEqual([0]);
    const amounts = computeInvoiceAmounts({
      voucherType: 'FACTURA_A',
      currency: 'ARS',
      exchangeRate: null,
      globalDiscountPercent: null,
      globalDiscountAmount: null,
      lines: [{ quantity: 2, unitPrice: 1000, vatRate: 21, discountPercent: null, discountAmount: Number(formLine?.discountAmount) }],
    });
    expect(amounts.total).toBe(result.printedTotal);
  });

  it('si cantidad × precio coincide con el subtotal no hay descuento ni marca', () => {
    const result = saleFormFromReading(read(), ctx());
    expect(result.values.lines?.[0].discountAmount).toBeUndefined();
    expect(result.lineReview).toEqual([]);
    // El redondeo a centavos del precio unitario no cuenta como diferencia.
    const rounded = saleFormFromReading(
      read({ lines: [line({ quantity: 3, unitPrice: 33.33, subtotal: 100 })] }),
      ctx()
    );
    expect(rounded.values.lines?.[0]).toMatchObject({ unitPrice: '33.33' });
    expect(rounded.values.lines?.[0].discountAmount).toBeUndefined();
    expect(rounded.lineReview).toEqual([]);
  });

  it('si el subtotal da más que cantidad × precio, el precio sale del subtotal y la línea se marca', () => {
    const result = saleFormFromReading(
      read({ lines: [line({ quantity: 2, unitPrice: 1000, subtotal: 2100 })] }),
      ctx()
    );
    expect(result.values.lines?.[0]).toMatchObject({ unitPrice: '1050' });
    expect(result.values.lines?.[0].discountAmount).toBeUndefined();
    expect(result.lineReview).toEqual([0]);
  });

  it('un CAE leído sin su vencimiento marca el CAE, también sin punto de venta electrónico', () => {
    const result = saleFormFromReading(read({ caeExpiryDate: null }), ctx());
    expect(result.issued).toEqual({ number: '1234', cae: '74123456789012', caeExpiryDate: undefined });
    expect(result.review).toContain('cae');
    const manual = saleFormFromReading(
      read({ caeExpiryDate: null }),
      ctx({ pointsOfSale: [{ id: POS_ID, number: 3, afipEnabled: false }] })
    );
    expect(manual.review).toContain('cae');
  });

  it.each(['M', 'E'] as const)('una factura %s bloquea', (letter) => {
    const result = saleFormFromReading(read({ voucherType: null, letter }), ctx());
    expect(result.blockers).toEqual([`Es una factura ${letter}: todavía no se puede cargar desde archivo`]);
  });

  it('una factura A con la letra leída no bloquea', () => {
    expect(saleFormFromReading(read({ letter: 'A' }), ctx()).blockers).toEqual([]);
  });

  it('sin CAE y con punto de venta electrónico marca el CAE', () => {
    const result = saleFormFromReading(read({ cae: null, caeExpiryDate: null }), ctx());
    expect(result.issued).toEqual({ number: '1234', cae: '', caeExpiryDate: undefined });
    expect(result.review).toContain('cae');
    const manual = saleFormFromReading(
      read({ cae: null, caeExpiryDate: null }),
      ctx({ pointsOfSale: [{ id: POS_ID, number: 3, afipEnabled: false }] })
    );
    expect(manual.review).not.toContain('cae');
  });

  it('una percepción con importe bloquea', () => {
    const result = saleFormFromReading(
      read({
        perceptions: [
          { type: 'IIBB', description: 'Perc. IIBB', jurisdiction: null, rate: 3, baseAmount: 150000, amount: 4500 },
        ],
      }),
      ctx()
    );
    expect(result.blockers).toEqual([
      'Trae percepciones (IIBB 3 %): el formulario de venta todavía no las admite',
    ]);
  });

  it('una percepción en cero no bloquea', () => {
    const result = saleFormFromReading(
      read({
        perceptions: [{ type: 'IIBB', description: '', jurisdiction: null, rate: null, baseAmount: null, amount: 0 }],
      }),
      ctx()
    );
    expect(result.blockers).toEqual([]);
  });

  it('las líneas no gravadas o exentas bloquean', () => {
    const result = saleFormFromReading(read({ lines: [line({ lineType: 'EXEMPT' })] }), ctx());
    expect(result.blockers).toEqual(['Trae importes no gravados o exentos: el formulario de venta todavía no los admite']);
  });

  it('un recibo bloquea', () => {
    const result = saleFormFromReading(read({ voucherType: 'RECIBO' }), ctx());
    expect(result.blockers).toContain('Es un recibo, no una factura');
  });

  it('la moneda OTHER bloquea y USD pide tipo de cambio si no se leyó', () => {
    expect(saleFormFromReading(read({ currency: 'OTHER' }), ctx()).blockers).toEqual([
      'La factura está en una moneda que no se puede cargar (solo pesos o dólares)',
    ]);
    const usd = saleFormFromReading(read({ currency: 'USD', exchangeRate: null }), ctx());
    expect(usd.values).toMatchObject({ currency: 'USD', exchangeRate: '' });
    expect(usd.review).toContain('currency');
    const withRate = saleFormFromReading(read({ currency: 'USD', exchangeRate: 1050.5 }), ctx());
    expect(withRate.values.exchangeRate).toBe('1050.5');
    expect(withRate.review).not.toContain('currency');
  });

  it('si el receptor es la empresa, la recibimos nosotros', () => {
    const result = saleFormFromReading(
      read({ recipient: { name: 'Yo', taxId: COMPANY, taxCondition: null } }),
      ctx()
    );
    expect(result.wrongCompany).toBe('RECEIVED_BY_US');
    expect(result.newCustomer).toBeNull();
  });

  it('si el emisor leído no es la empresa, es de otro emisor', () => {
    const result = saleFormFromReading(
      read({ issuer: { name: 'Otro', taxId: '30711111118', taxCondition: null } }),
      ctx()
    );
    expect(result.wrongCompany).toBe('OTHER_ISSUER');
  });

  it('dos productos con el mismo nombre no se eligen y la línea queda marcada', () => {
    const result = saleFormFromReading(
      read({ lines: [line({ code: null })] }),
      ctx({ products: [product({ code: 'A' }), product({ id: 'otro', code: 'B' })] })
    );
    expect(result.values.lines?.[0].productId).toBe('');
    expect(result.lineReview).toEqual([0]);
  });

  it('un renglón negativo en una factura va como descuento general', () => {
    const result = saleFormFromReading(
      read({
        lines: [
          line(),
          line({ code: null, description: 'Bonificación', quantity: 1, unitPrice: -1000, subtotal: -1000 }),
        ],
      }),
      ctx()
    );
    expect(result.values.lines).toHaveLength(1);
    expect(result.values.globalDiscountAmount).toBe('1000');
    expect(result.notices).toContain(
      `Se cargó un descuento de ${new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(1000)} como descuento general: revisalo`
    );
  });

  it('suma varios descuentos sin separadores de miles', () => {
    const discount = (subtotal: number) =>
      line({ code: null, description: 'Bonif.', quantity: 1, unitPrice: subtotal, subtotal });
    const result = saleFormFromReading(read({ lines: [line(), discount(-1000), discount(-0.5)] }), ctx());
    expect(result.values.globalDiscountAmount).toBe('1000.5');
  });
});
