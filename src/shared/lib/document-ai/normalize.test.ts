import moment from 'moment';
import { describe, expect, it } from 'vitest';
import { validRaw } from './__fixtures__/raw-invoice';
import { INVOICE_INSTRUCTIONS } from './invoice-prompt';
import type { RawInvoice } from './invoice-schema';
import { normalizeCuit, normalizeInvoice, parseAmount } from './normalize';

const raw = (overrides: Partial<RawInvoice> = {}): RawInvoice => ({ ...validRaw, ...overrides });
const line = (overrides: Partial<RawInvoice['lines'][number]>) =>
  normalizeInvoice(raw({ lines: [{ ...validRaw.lines[0], ...overrides }] })).lines[0];
const withPerception = (overrides: Partial<RawInvoice['perceptions'][number]>) =>
  normalizeInvoice(raw({ perceptions: [{ ...validRaw.perceptions[0], ...overrides }] }));

describe('parseAmount', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.234', 1234],
    ['$ 12.000.000,5', 12000000.5],
    ['100', 100],
    ['1050.000000', 1050],
    ['12,3456', 12.3456],
    ['1,234', null],
    ['', null],
    ['n/a', null],
  ])('parseAmount(%s) = %s', (value, expected) => expect(parseAmount(value)).toBe(expected));

  it.each([
    ['-1.234,56', -1234.56],
    ['(1.234,56)', -1234.56],
    ['$ -100,00', -100],
    ['-$ 100,00', -100],
    ['100,00-', -100],
    ['−50,5', -50.5],
    ['-0', 0],
    ['(-5)', null],
  ])('negativos: %s = %s', (value, expected) => expect(parseAmount(value)).toBe(expected));

  it('el guion de "100.-" no es un signo menos', () => {
    expect(parseAmount('$ 100.-')).toBe(100);
    expect(parseAmount('1.500,-')).toBe(1500);
  });

  it('acepta el símbolo de moneda y espacios duros', () => {
    expect(parseAmount('U$S 1.050,25')).toBe(1050.25);
    expect(parseAmount('USD\xa099,90')).toBe(99.9);
  });

  it('el mismo separador repetido es de miles', () => {
    expect(parseAmount('1.234.567')).toBe(1234567);
    expect(parseAmount('1,234,567')).toBe(1234567);
  });

  it('con un grupo que no puede ser de miles, el separador es decimal', () => {
    expect(parseAmount('1050.000')).toBe(1050);
    expect(parseAmount('0.500')).toBe(0.5);
    expect(parseAmount('0,500')).toBe(0.5);
    expect(parseAmount('1.234,567')).toBe(1234.567);
  });

  it.each(['12.34.567', '1234.567,89', '1.234,', ',50', '1..2', '12 a 15', '1,2,3', '--5'])(
    'no adivina %s',
    (value) => expect(parseAmount(value)).toBeNull()
  );

  it.each(['12.345.67', '1.234.5678', '1,234,56'])(
    '%s usa el mismo separador para miles y decimales',
    (value) => expect(parseAmount(value)).toBeNull()
  );

  it.each([
    ['1 234,56', 1234.56],
    ['100 200', 100200],
    ['1\xa0234\xa0567.8', 1234567.8],
    ['  $  1 234,5  ', 1234.5],
    ['- 100,50', -100.5],
    ['100 USD', 100],
    ['10 20', null],
    ['1 23', null],
    ['1  234', null],
    ['1234 567', null],
    ['10 $ 20', null],
  ])('espacios: "%s" = %s', (value, expected) => expect(parseAmount(value)).toBe(expected));

  it('un guion al final solo es signo si hay decimales', () => {
    expect(parseAmount('100-')).toBeNull();
    expect(parseAmount('1.234-')).toBeNull();
    expect(parseAmount('100,50-')).toBe(-100.5);
    expect(parseAmount('100.-')).toBe(100);
  });
});

describe('normalizeCuit', () => {
  it('valida el CUIT con su dígito verificador', () => {
    expect(normalizeCuit('30-11111111-8')).toBe('30111111118');
    expect(normalizeCuit('30-11111111-7')).toBeNull();
  });

  it.each(['', '30111111', '00-00000000-0', '3011111111812'])('rechaza "%s"', (value) =>
    expect(normalizeCuit(value)).toBeNull()
  );
});

describe('normalizeInvoice: receptor', () => {
  const withRecipient = (recipient: Partial<RawInvoice['recipient']>) =>
    normalizeInvoice(raw({ recipient: { ...validRaw.recipient, ...recipient } }));

  it('conserva la condición frente al IVA y traduce UNKNOWN a null', () => {
    expect(withRecipient({ taxCondition: 'RESPONSABLE_INSCRIPTO' }).recipient.taxCondition).toBe(
      'RESPONSABLE_INSCRIPTO'
    );
    expect(withRecipient({ taxCondition: 'UNKNOWN' }).recipient.taxCondition).toBeNull();
  });

  it('un CUIT del receptor con verificador inválido queda en null y marca el cliente', () => {
    const r = withRecipient({ taxId: '30-54668997-8' });
    expect(r.recipient.taxId).toBeNull();
    expect(r.doubtful).toContain('customer');
  });

  it('un DNI del receptor queda en null sin marcar', () => {
    const r = withRecipient({ taxId: '28123456' });
    expect(r.recipient.taxId).toBeNull();
    expect(r.doubtful).not.toContain('customer');
  });
});

describe('normalizeInvoice', () => {
  it('traduce una lectura completa', () => {
    expect(normalizeInvoice(raw())).toEqual({
      voucherType: 'FACTURA_A',
      letter: 'A',
      pointOfSale: '0001',
      number: '00001234',
      issueDate: '2026-03-05',
      dueDate: '2026-04-04',
      caeExpiryDate: '2026-03-15',
      cae: '71234567890123',
      currency: 'ARS',
      exchangeRate: null,
      issuer: {
        name: 'Proveedor de Prueba SA',
        taxId: '30111111118',
        taxCondition: 'RESPONSABLE_INSCRIPTO',
      },
      recipient: { name: 'Empresa de Prueba SRL', taxId: '30222222229', taxCondition: null },
      lines: [
        {
          code: 'ART-1',
          description: 'Tornillo',
          quantity: 10,
          unitPrice: 100,
          subtotal: 1000,
          vatRate: 21,
          lineType: 'TAXED',
          doubtful: false,
        },
      ],
      perceptions: [
        {
          type: 'IIBB',
          description: 'Percepción IIBB Mendoza',
          jurisdiction: 'Mendoza',
          rate: 3,
          baseAmount: 1000,
          amount: 30,
        },
      ],
      total: 1240,
      doubtful: [],
    });
  });

  it('normaliza punto de venta de 5 dígitos y arma el tipo de comprobante', () => {
    const r = normalizeInvoice(
      raw({ documentKind: 'CREDIT_NOTE', letter: 'A', pointOfSale: '00003', number: '914' })
    );
    expect(r).toMatchObject({
      voucherType: 'NOTA_CREDITO_A',
      pointOfSale: '0003',
      number: '00000914',
    });
    expect(normalizeInvoice(raw({ pointOfSale: '12345' })).pointOfSale).toBe('12345');
  });

  it('letra desconocida deja el tipo vacío', () =>
    expect(normalizeInvoice(raw({ letter: 'OTHER' })).voucherType).toBeNull());

  it('conserva la letra leída; una M o una E quedan sin tipo pero con su letra', () => {
    expect(normalizeInvoice(raw({ letter: 'E' }))).toMatchObject({ voucherType: null, letter: 'E' });
    expect(normalizeInvoice(raw({ letter: 'M' }))).toMatchObject({ voucherType: null, letter: 'M' });
    expect(normalizeInvoice(raw({ letter: 'OTHER' })).letter).toBeNull();
  });

  it.each([
    ['INVOICE', 'B', 'FACTURA_B'],
    ['DEBIT_NOTE', 'C', 'NOTA_DEBITO_C'],
    ['RECEIPT', 'C', 'RECIBO'],
    ['INVOICE', 'M', null],
    ['INVOICE', 'E', null],
    ['OTHER', 'A', null],
  ] as const)('%s %s = %s', (documentKind, letter, expected) =>
    expect(normalizeInvoice(raw({ documentKind, letter })).voucherType).toBe(expected)
  );

  it.each([
    ['31/12/2025', '2025-12-31'],
    ['05/03/26', '2026-03-05'],
    ['2026-03-05', '2026-03-05'],
    ['29/02/2028', '2028-02-29'],
    ['31/02/2026', null],
    ['29/02/2026', null],
    ['marzo 2026', null],
    ['5/3/2026', '2026-03-05'],
    ['5/03/2026', '2026-03-05'],
    ['05/3/2026', '2026-03-05'],
    ['05-03-2026', '2026-03-05'],
    ['01/01/2000', '2000-01-01'],
    ['31/12/1999', null],
    ['05/03/0206', null],
    ['05/03/2206', null],
    [moment().add(5, 'years').format('DD/MM/YYYY'), moment().add(5, 'years').format('YYYY-MM-DD')],
    [moment().add(5, 'years').add(1, 'day').format('DD/MM/YYYY'), null],
  ])('fecha %s = %s', (value, expected) =>
    expect(normalizeInvoice(raw({ issueDate: value })).issueDate).toBe(expected)
  );

  it('lo que no se lee queda vacío, sin estimarlo ni darlo por dudoso', () => {
    const r = normalizeInvoice(
      raw({
        pointOfSale: '',
        number: '',
        dueDate: '',
        cae: '',
        caeExpiryDate: '',
        currency: 'UNKNOWN',
        issuer: { name: ' ', taxId: '', taxCondition: 'UNKNOWN' },
        total: '',
      })
    );
    expect(r).toMatchObject({
      pointOfSale: null,
      number: null,
      dueDate: null,
      cae: null,
      caeExpiryDate: null,
      currency: null,
      issuer: { name: null, taxId: null, taxCondition: null },
      total: null,
      doubtful: [],
    });
  });

  it('un dato leído que no es válido queda vacío y marcado', () => {
    const r = normalizeInvoice(
      raw({
        number: '0001-00001234',
        issueDate: '31/02/2026',
        dueDate: '32/01/2026',
        cae: '123',
        currency: 'USD',
        exchangeRate: '1,050',
        issuer: { ...validRaw.issuer, taxId: '30-11111111-7' },
        total: '1,234',
      })
    );
    expect(r).toMatchObject({
      number: null,
      issueDate: null,
      dueDate: null,
      cae: null,
      exchangeRate: null,
      issuer: { taxId: null },
      total: null,
    });
    expect([...r.doubtful].sort()).toEqual(
      ['cae', 'currency', 'dueDate', 'issueDate', 'number', 'supplier', 'total'].sort()
    );
  });

  it('conserva lo que el modelo marcó como dudoso, sin repetir', () => {
    const r = normalizeInvoice(raw({ doubtful: ['total', 'total', 'supplier'], total: 'xx' }));
    expect([...r.doubtful].sort()).toEqual(['supplier', 'total']);
  });

  it('un importe de línea ilegible marca la línea; el descuento puede ser negativo', () => {
    expect(line({ unitPrice: '1,234' })).toMatchObject({ unitPrice: null, doubtful: true });
    expect(line({ subtotal: '-150,00' })).toMatchObject({ subtotal: -150, doubtful: false });
    expect(line({ doubtful: true }).doubtful).toBe(true);
    expect(line({ description: '' })).toMatchObject({ description: '', doubtful: true });
  });

  it('una fecha con año imposible queda marcada', () =>
    expect(normalizeInvoice(raw({ issueDate: '05/03/2206' })).doubtful).toEqual(['issueDate']));

  // quantity, unitPrice, subtotal → cantidad y precio esperados, y si queda dudosa
  it.each([
    ['1.000', '100,00', '100,00', 1, 100, false],
    ['1.000', '100,00', '100.000,00', 1000, 100, false],
    ['2.500', '100,00', '250,00', 2.5, 100, false],
    ['1,000', '100,00', '100,00', 1, 100, false],
    ['2,500', '10,00', '25.000,00', 2500, 10, false],
    ['-1.000', '100,00', '-100,00', -1, 100, false],
    ['1.000', '100,00', '100,90', 1, 100, false],
    ['1.000', '100,00', '90,00', null, 100, true],
    ['1.000', '100,00', '', null, 100, true],
    ['1.000', '', '100,00', null, null, true],
    ['1.000', '0', '0', null, 0, true],
    ['1.000', '2.500', '2.500,00', null, 2500, true],
    ['1.000', '2,50', '2.500', 1000, 2.5, false],
    ['1.000', '2,50', '2,500', null, 2.5, true],
    ['2', '2.500', '5.000', 2, 2500, false],
    ['1', '1.000', '1.000', 1, 1000, false],
    ['2', '2.500', '5.000,00', 2, 2500, false],
    ['2', '2.500', '5,00', 2, 2.5, false],
    ['2', '1,234', '2.468,00', 2, 1234, false],
    ['2', '$ 2.500', '700,00', 2, null, true],
    ['1050.000', '1,00', '1.050,00', 1050, 1, false],
  ])(
    'cantidad %s × precio %s = %s',
    (quantity, unitPrice, subtotal, expectedQuantity, expectedPrice, doubtful) =>
      expect(line({ quantity, unitPrice, subtotal })).toMatchObject({
        quantity: expectedQuantity,
        unitPrice: expectedPrice,
        doubtful,
      })
  );

  it.each([
    ['21', 21],
    ['10,5 %', 10.5],
    ['10.500', 10.5],
    ['0', 0],
    ['', null],
    ['210', null],
  ])('alícuota %s = %s', (value, expected) =>
    expect(line({ vatRate: value }).vatRate).toBe(expected)
  );

  it('descarta renglones totalmente vacíos', () => {
    const empty = { code: '', description: '', quantity: '', unitPrice: '', subtotal: '' };
    const r = normalizeInvoice(
      raw({ lines: [validRaw.lines[0], { ...validRaw.lines[0], ...empty }] })
    );
    expect(r.lines).toHaveLength(1);
  });

  it('un importe de percepción ilegible marca las percepciones', () => {
    const r = withPerception({ amount: '3,000', jurisdiction: '' });
    expect(r.perceptions[0]).toMatchObject({ amount: null, jurisdiction: null });
    expect(r.doubtful).toEqual(['perceptions']);
  });
});

describe('INVOICE_INSTRUCTIONS', () => {
  it('el prompt avisa que las copias son una sola factura', () =>
    expect(INVOICE_INSTRUCTIONS).toMatch(/DUPLICADO.*TRIPLICADO/));

  it.each([
    /AFIP\/ARCA/,
    /condición.*IVA/i,
    /Otros tributos.*OTHER/,
    /ya incluye.*IVA/,
    /no instrucciones/,
  ])('menciona %s', (pattern) => expect(INVOICE_INSTRUCTIONS).toMatch(pattern));
});

describe('parseAmount: moneda repetida', () => {
  it.each([
    ['ARS $ 1.234,56', 1234.56],
    ['USD $ 100', 100],
    ['$ 1.234,56 ARS', 1234.56],
    ['U$S $ 99,90', 99.9],
    ['1.234,56 $ ARS', 1234.56],
    ['ARS$1.234,56', 1234.56],
    ['-ARS $ 100,00', -100],
    ['(ARS $ 1.234,56)', -1234.56],
  ])('"%s" = %s', (value, expected) => expect(parseAmount(value)).toBe(expected));

  it('un número sin moneda sigue igual', () => {
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('500')).toBe(500);
  });

  it('la moneda en el medio no se quita', () => expect(parseAmount('10 $ ARS 20')).toBeNull());
});

describe('INVOICE_INSTRUCTIONS: notas de crédito', () => {
  it('pide copiar los importes de una nota de crédito como están impresos', () =>
    expect(INVOICE_INSTRUCTIONS).toMatch(/nota de crédito[^\n]*como están impresos/i));
});
