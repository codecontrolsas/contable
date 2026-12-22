import moment from 'moment';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  findManyNotes: vi.fn(),
  findPointOfSale: vi.fn(),
  findCustomer: vi.fn(),
  createInvoice: vi.fn(),
}));

vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const tx = {
  salesInvoice: { findFirst: vi.fn(async () => null), create: mocks.createInvoice },
  deliveryNote: { updateMany: vi.fn() },
};
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    deliveryNote: { findMany: mocks.findManyNotes },
    salesPointOfSale: { findFirst: mocks.findPointOfSale },
    contractor: { findUnique: mocks.findCustomer },
    $transaction: (cb: (t: typeof tx) => unknown) => cb(tx),
  },
}));

const { invoiceDeliveryNotes } = await import('./actions.server');

describe('invoiceDeliveryNotes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    // 23:30 hora local: con new Date() la fecha se correría al día siguiente en un servidor en UTC
    vi.setSystemTime(new Date(2026, 11, 22, 23, 30));
    mocks.findManyNotes.mockResolvedValue([
      { id: 'dn-1', fullNumber: 'R-0001', status: 'ACCEPTED', customerId: 'cust-1', lines: [] },
    ]);
    mocks.findPointOfSale.mockResolvedValue({ id: 'pos-1', number: 2, afipEnabled: true });
    mocks.findCustomer.mockResolvedValue({ taxCondition: 'RESPONSABLE_INSCRIPTO' });
    mocks.createInvoice.mockResolvedValue({ id: 'inv-1', fullNumber: '0002-BORRADOR' });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('la factura en borrador toma como fecha de emisión el día de hoy al mediodía local', async () => {
    await invoiceDeliveryNotes(['dn-1']);

    const { issueDate } = mocks.createInvoice.mock.calls[0][0].data as { issueDate: Date };
    expect(moment(issueDate).format('YYYY-MM-DD HH:mm')).toBe('2026-12-22 12:00');
  });
});
