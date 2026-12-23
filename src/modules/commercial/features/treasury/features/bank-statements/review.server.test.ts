import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import type { ReadStatementPage } from '@/shared/lib/document-ai/statement-schema';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const db = vi.hoisted(() => ({
  bankAccount: { findFirst: vi.fn() },
  bankMovement: { findMany: vi.fn(), findFirst: vi.fn() },
  check: { findMany: vi.fn() },
  supplier: { findMany: vi.fn() },
  contractor: { findMany: vi.fn() },
}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: db }));

const { buildStatementReview } = await import('./review.server');

type Row = ReadStatementPage['rows'][number];

const header = (overrides: Partial<ReadStatementPage['header']> = {}): ReadStatementPage['header'] => ({
  bankName: 'Banco Galicia',
  accountNumber: null,
  cbu: null,
  periodFrom: '01/11/2026',
  periodTo: '30/11/2026',
  openingBalance: null,
  closingBalance: null,
  ...overrides,
});

const row = (overrides: Partial<Row>): Row => ({
  page: 1,
  line: 0,
  dateText: '05/11/2026',
  description: 'MOVIMIENTO',
  reference: null,
  amount: -100,
  balance: null,
  counterpartyTaxId: null,
  checkNumber: null,
  kind: 'OTHER',
  ...overrides,
});

const pages = (rows: Row[], headerOverrides: Partial<ReadStatementPage['header']> = {}): ReadStatementPage[] => [
  { page: 1, header: header(headerOverrides), rows },
];

let movements: Record<string, unknown>[] = [];
let lastUsed: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  movements = [];
  lastUsed = {};
  db.bankAccount.findFirst.mockResolvedValue({
    id: 'b1',
    accountNumber: '4012-345678/9',
    cbu: null,
    currency: 'ARS',
    accountId: 'bank-acc',
  });
  db.bankMovement.findMany.mockImplementation(async () => movements);
  db.bankMovement.findFirst.mockImplementation(
    async ({ where }: { where: { type: string } }) => lastUsed[where.type] ?? null
  );
  db.check.findMany.mockResolvedValue([]);
  db.supplier.findMany.mockResolvedValue([]);
  db.contractor.findMany.mockResolvedValue([]);
});

describe('buildStatementReview', () => {
  it('número de cuenta distinto: avisa', async () => {
    const other = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([], { accountNumber: '4012-999999/1' }),
    });
    expect(other.accountMismatch).toBe(true);

    const same = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([], { accountNumber: '345678/9' }),
    });
    expect(same.accountMismatch).toBe(false);

    const unread = await buildStatementReview('c1', { bankAccountId: 'b1', pages: pages([]) });
    expect(unread.accountMismatch).toBe(false);
  });

  it('CBU distinto: avisa aunque el número coincida', async () => {
    db.bankAccount.findFirst.mockResolvedValue({
      id: 'b1',
      accountNumber: '4012-345678/9',
      cbu: '0070012345678901234567',
      currency: 'ARS',
      accountId: 'bank-acc',
    });
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([], { accountNumber: '4012-345678/9', cbu: '0170099999999999999999' }),
    });
    expect(review.accountMismatch).toBe(true);
  });

  it('cuenta de otra empresa: no arma la revisión', async () => {
    db.bankAccount.findFirst.mockResolvedValue(null);
    await expect(buildStatementReview('c1', { bankAccountId: 'b1', pages: pages([]) })).rejects.toThrow(
      'Cuenta bancaria no encontrada'
    );
    expect(db.bankAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'b1', companyId: 'c1' } })
    );
  });

  it('renglón ya registrado cruza con el movimiento de la cuenta', async () => {
    movements = [
      {
        id: 'm1',
        type: 'TRANSFER_IN',
        amount: new Prisma.Decimal(285862.5),
        date: new Date('2026-11-03T03:00:00Z'),
        description: 'TRANSF RECIBIDA',
        reference: null,
        statementId: null,
        createdAt: new Date('2026-11-03T12:00:00Z'),
        receipt: { fullNumber: 'REC 0001-00000012' },
        paymentOrder: null,
        check: null,
      },
    ];
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([row({ dateText: '03/11/2026', amount: 285862.5, kind: 'TRANSFER_IN' })]),
    });
    expect(review.rows[0].match).toEqual({ kind: 'ALREADY_RECORDED', movementId: 'm1', label: 'REC 0001-00000012' });
    // Lo ya registrado no se crea: no busca cuenta contable sugerida.
    expect(db.bankMovement.findFirst).not.toHaveBeenCalled();
    const where = db.bankMovement.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: 'c1', bankAccountId: 'b1' });
    expect(db.check.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: 'c1', type: 'OWN', status: 'DELIVERED' }) })
    );
  });

  it('sugiere la última cuenta contable usada para ese tipo', async () => {
    lastUsed = {
      FEE: {
        journalEntry: {
          lines: [
            { accountId: 'bank-acc', account: { isActive: true, isLeaf: true } },
            { accountId: 'gastos-bancarios', account: { isActive: true, isLeaf: true } },
          ],
        },
      },
    };
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([
        row({ description: 'COMISION MANT CUENTA', amount: -8500, kind: 'FEE' }),
        row({ line: 1, description: 'TRANSF', amount: -100, kind: 'TRANSFER_OUT' }),
      ]),
    });
    expect(review.rows[0]).toMatchObject({ movementType: 'FEE', destination: 'ACCOUNT', suggestedAccountId: 'gastos-bancarios' });
    expect(review.rows[1]).toMatchObject({ movementType: 'TRANSFER_OUT', suggestedAccountId: null });
    expect(db.bankMovement.findFirst).toHaveBeenCalledTimes(2);
    expect(db.bankMovement.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'c1', bankAccountId: 'b1', type: 'FEE', journalEntryId: { not: null } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      })
    );
  });

  it('no sugiere una cuenta que dejó de ser imputable (ahora tiene subcuentas)', async () => {
    lastUsed = {
      FEE: {
        journalEntry: {
          lines: [
            { accountId: 'bank-acc', account: { isActive: true, isLeaf: true } },
            { accountId: 'gastos', account: { isActive: true, isLeaf: false } },
          ],
        },
      },
    };
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([row({ description: 'COMISION', amount: -8500, kind: 'FEE' })]),
    });
    expect(review.rows[0]).toMatchObject({ movementType: 'FEE', suggestedAccountId: null });
  });

  it('propone proveedor por CUIT en un egreso', async () => {
    db.supplier.findMany.mockResolvedValue([{ id: 'prov-1', taxId: '30-71234567-8' }]);
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([
        row({ description: 'TRANSF A 30712345678', amount: -150000, kind: 'TRANSFER_OUT', counterpartyTaxId: '30712345678' }),
      ]),
    });
    expect(review.rows[0]).toMatchObject({ destination: 'PAYMENT_ORDER', suggestedPartyId: 'prov-1', match: { kind: 'NEW' } });
    expect(db.supplier.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: 'c1' }) })
    );
    expect(db.contractor.findMany).not.toHaveBeenCalled();
  });

  it('controla el saldo con los renglones unidos', async () => {
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([row({ amount: -100 }), row({ line: 1, amount: 50 })], { openingBalance: 1000, closingBalance: 950 }),
    });
    expect(review.balance.status).toBe('OK');
    expect(review.statement.rows).toHaveLength(2);
  });

  it('ofrece para cada ambiguo solo los movimientos libres, con su etiqueta', async () => {
    const movement = (id: string, statementId: string | null) => ({
      id,
      type: 'TRANSFER_IN',
      amount: new Prisma.Decimal(500),
      date: new Date('2026-11-05T03:00:00Z'),
      description: 'TRANSF ' + id,
      reference: null,
      statementId,
      createdAt: new Date('2026-11-05T12:00:00Z'),
      receipt: null,
      paymentOrder: null,
      check: null,
    });
    movements = [movement('m1', null), movement('m2', null), movement('m3', 'st-1')];
    const review = await buildStatementReview('c1', {
      bankAccountId: 'b1',
      pages: pages([row({ dateText: '05/11/2026', amount: 500, kind: 'TRANSFER_IN' })]),
    });
    const key = review.rows[0].key;
    expect(review.rows[0].match.kind).toBe('AMBIGUOUS');
    expect(review.ambiguousOptions[key].map((o) => o.movementId).sort()).toEqual(['m1', 'm2']);
    expect(review.ambiguousOptions[key][0]).toMatchObject({ date: '2026-11-05', amount: 500, label: expect.stringContaining('05/11/2026') });
  });

  it('hojas inválidas: rechaza', async () => {
    await expect(
      buildStatementReview('c1', { bankAccountId: 'b1', pages: [{ page: 1, header: header(), rows: [{ amount: 'x' }] }] as never })
    ).rejects.toThrow();
    expect(db.bankAccount.findFirst).not.toHaveBeenCalled();
  });
});
