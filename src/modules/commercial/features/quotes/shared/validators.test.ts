import { describe, expect, it } from 'vitest';
import { createQuoteSchema, quoteFormSchema } from './validators';

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';

const base = {
  recipientType: 'customer' as const,
  customerId: '22222222-2222-4222-8222-222222222222',
  issueDate: '2026-12-08',
  currency: 'USD' as const,
};

const line = (overrides: Record<string, string>) => ({
  productId: PRODUCT_ID,
  description: 'Horas de desarrollo',
  quantity: '1',
  unitPrice: '45',
  vatRate: '21',
  ...overrides,
});

describe('createQuoteSchema billing mode', () => {
  it('accepts consumption line without quantity', () => {
    const parsed = createQuoteSchema.parse({
      ...base,
      lines: [line({ billingMode: 'CONSUMPTION', quantity: '' })],
    });
    expect(parsed.lines[0].billingMode).toBe('CONSUMPTION');
    expect(parsed.lines[0].quantity).toBe(0);
  });

  it('rejects fixed line with zero quantity', () => {
    const result = createQuoteSchema.safeParse({
      ...base,
      lines: [line({ billingMode: 'FIXED', quantity: '0' })],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('La cantidad es requerida');
  });

  it('rejects consumption line with discount amount', () => {
    const result = createQuoteSchema.safeParse({
      ...base,
      lines: [line({ billingMode: 'CONSUMPTION', quantity: '', discountAmount: '10' })],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(
      'Las líneas a consumo solo admiten descuento porcentual',
    );
  });

  it('defaults billingMode to FIXED', () => {
    const parsed = createQuoteSchema.parse({ ...base, lines: [line({ quantity: '12' })] });
    expect(parsed.lines[0].billingMode).toBe('FIXED');
    expect(parsed.lines[0].quantity).toBe(12);
  });
});

describe('quoteFormSchema billing mode', () => {
  it('accepts consumption line without quantity in the form', () => {
    const result = quoteFormSchema.safeParse({
      ...base,
      issueDate: new Date('2026-12-08'),
      lines: [line({ billingMode: 'CONSUMPTION', quantity: '' })],
    });
    expect(result.success).toBe(true);
  });
});
