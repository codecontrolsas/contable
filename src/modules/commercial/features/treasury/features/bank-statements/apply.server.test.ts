import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client';
import { UserFacingError } from '@/shared/utils/action-result';
import { parseImportedDate } from '@/shared/utils/import-dates';
import type { ApplyRow, ApplyStatementInput } from './validators';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

interface FakeMovement {
  id: string;
  type: string;
  amount: Prisma.Decimal;
  date: Date;
  description: string;
  reference: string | null;
  statementId: string | null;
  createdAt: Date;
  check: { id: string; type: 'OWN' | 'THIRD_PARTY'; status: string } | null;
}
interface FakeCheck {
  id: string;
  type: 'OWN' | 'THIRD_PARTY';
  status: string;
  checkNumber: string;
  amount: Prisma.Decimal;
}

const state = vi.hoisted(() => ({
  movements: [] as FakeMovement[],
  checks: [] as FakeCheck[],
  statements: [] as { id: string; fileKey: string }[],
  balance: 0,
  seq: 0,
}));

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  bankAccount: { findFirst: vi.fn(), update: vi.fn() },
  bankStatement: { findFirst: vi.fn(), create: vi.fn() },
  bankMovement: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  check: { findMany: vi.fn(), updateMany: vi.fn() },
  account: { findFirst: vi.fn() },
  supplier: { findMany: vi.fn() },
  contractor: { findMany: vi.fn() },
}));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: { ...db, $transaction: async (fn: (tx: unknown) => unknown) => fn(db) },
}));

const createEntry = vi.hoisted(() => vi.fn());
vi.mock('../bank-movements/lib/journal-entry.server', () => ({
  createJournalEntryForBankMovement: (...args: unknown[]) => createEntry(...args),
}));

const { applyStatementForCompany } = await import('./apply.server');

const CHANGED = 'Los movimientos de la cuenta cambiaron mientras revisabas. Actualizá el resumen.';
const UPLOADED_AT = Date.now() - 60_000;
const KEY = `acme-sa/comercial/resumenes-bancarios/123/resumen-${UPLOADED_AT}-ab12cd.pdf`;
const BEFORE_UPLOAD = new Date(UPLOADED_AT - 86_400_000);
const ctx = { companyId: 'c1', userId: 'u1' };

const movement = (overrides: Partial<FakeMovement>): FakeMovement => ({
  id: 'm1',
  type: 'DEPOSIT',
  amount: new Prisma.Decimal(2000),
  date: parseImportedDate('2026-11-05') as Date,
  description: 'DEPOSITO',
  reference: null,
  statementId: null,
  createdAt: BEFORE_UPLOAD,
  check: null,
  ...overrides,
});

const row = (overrides: Partial<ApplyRow>): ApplyRow => ({
  key: 'p1-l0',
  date: '2026-11-05',
  description: 'RENGLON',
  reference: null,
  amount: -100,
  counterpartyTaxId: null,
  action: { kind: 'NEW', type: 'DEBIT', destination: 'NONE', accountId: null },
  ...overrides,
});

const input = (rows: ApplyRow[], overrides: Partial<ApplyStatementInput> = {}): ApplyStatementInput => ({
  bankAccountId: 'b1',
  uploadKey: KEY,
  fileName: 'Resumen noviembre.pdf',
  header: { periodFrom: '2026-11-01', periodTo: '2026-11-30', openingBalance: null, closingBalance: null },
  balanceConfirmed: false,
  rows,
  ...overrides,
});

const writes = () =>
  db.bankStatement.create.mock.calls.length +
  db.bankMovement.create.mock.calls.length +
  db.bankMovement.updateMany.mock.calls.length +
  db.check.updateMany.mock.calls.length +
  db.bankAccount.update.mock.calls.length +
  createEntry.mock.calls.length;

beforeEach(() => {
  vi.clearAllMocks();
  state.movements = [];
  state.checks = [];
  state.statements = [];
  state.balance = 1000;
  state.seq = 0;

  db.$queryRaw.mockResolvedValue([{ id: 'b1' }]);
  db.bankAccount.findFirst.mockResolvedValue({
    id: 'b1',
    bankName: 'Galicia',
    accountNumber: '123',
    accountId: 'bank-acc',
    currency: 'ARS',
    company: { name: 'Acme SA' },
  });
  db.bankAccount.update.mockImplementation(async ({ data }: { data: { balance: { increment: Prisma.Decimal } } }) => {
    state.balance += Number(data.balance.increment);
    return { balance: new Prisma.Decimal(state.balance) };
  });
  db.bankStatement.findFirst.mockImplementation(
    async ({ where }: { where: { fileKey: string } }) => state.statements.find((s) => s.fileKey === where.fileKey) ?? null
  );
  db.bankStatement.create.mockImplementation(async ({ data }: { data: { fileKey: string } }) => {
    const created = { id: `st${++state.seq}`, fileKey: data.fileKey };
    state.statements.push(created);
    return { id: created.id };
  });
  db.bankMovement.findMany.mockImplementation(async () =>
    state.movements.map((m) => ({ ...m, receipt: null, paymentOrder: null }))
  );
  db.bankMovement.create.mockImplementation(
    async ({ data }: { data: Omit<FakeMovement, 'id' | 'createdAt' | 'check'> }) => {
      const created: FakeMovement = { ...data, id: `new${++state.seq}`, createdAt: new Date(), check: null };
      state.movements.push(created);
      return { id: created.id };
    }
  );
  db.bankMovement.updateMany.mockImplementation(
    async ({ where, data }: { where: { id: string; statementId: null }; data: { statementId: string } }) => {
      const target = state.movements.find((m) => m.id === where.id && m.statementId === null);
      if (!target) return { count: 0 };
      target.statementId = data.statementId;
      return { count: 1 };
    }
  );
  db.check.findMany.mockImplementation(async () =>
    state.checks.filter((c) => c.type === 'OWN' && c.status === 'DELIVERED')
  );
  db.check.updateMany.mockImplementation(
    async ({ where, data }: { where: { id: string; status: string }; data: { status: string } }) => {
      const target = state.checks.find((c) => c.id === where.id && c.status === where.status);
      if (!target) return { count: 0 };
      target.status = data.status;
      return { count: 1 };
    }
  );
  db.account.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === 'intereses' || where.id === 'gastos' ? { id: where.id } : null
  );
  db.supplier.findMany.mockResolvedValue([]);
  db.contractor.findMany.mockResolvedValue([]);
  createEntry.mockResolvedValue({ id: 'je1', number: 77 });
});

describe('applyStatementForCompany', () => {
  it('nuevo con cuenta crea movimiento, asiento y sube el saldo', async () => {
    const result = await applyStatementForCompany(
      ctx,
      input([
        row({
          date: '2026-11-10',
          description: 'INTERESES',
          amount: 5000,
          action: { kind: 'NEW', type: 'INTEREST', destination: 'ACCOUNT', accountId: 'intereses' },
        }),
      ])
    );
    expect(createEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'c1',
        date: parseImportedDate('2026-11-10'),
        amount: 5000,
        isIncome: true,
        bankAccountId: 'bank-acc',
        counterpartAccountId: 'intereses',
        bankName: 'Galicia',
        accountNumber: '123',
      }),
      db
    );
    expect(db.bankMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: 'c1',
        bankAccountId: 'b1',
        type: 'INTEREST',
        amount: new Prisma.Decimal(5000),
        date: parseImportedDate('2026-11-10'),
        statementId: 'st1',
        reconciled: true,
        reconciledBy: 'u1',
        journalEntryId: 'je1',
        pendingDocument: null,
        createdBy: 'u1',
      }),
      select: { id: true },
    });
    expect(db.bankStatement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: 'c1',
        bankAccountId: 'b1',
        fileKey: KEY,
        fileName: 'Resumen noviembre.pdf',
        periodFrom: parseImportedDate('2026-11-01'),
        createdBy: 'u1',
      }),
      select: { id: true },
    });
    expect(result).toMatchObject({
      statementId: 'st1',
      reconciled: 0,
      created: 1,
      withoutEntry: 0,
      systemBalance: 6000,
      statementBalance: null,
      pending: [],
    });
  });

  it('cuenta contable de otra empresa: rechaza', async () => {
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: -10, action: { kind: 'NEW', type: 'FEE', destination: 'ACCOUNT', accountId: 'ajena' } })])
      )
    ).rejects.toThrow('Cuenta contable no encontrada o inactiva');
    expect(db.account.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ajena', companyId: 'c1', isActive: true } })
    );
  });

  it('pago a proveedor queda sin asiento y falta orden de pago', async () => {
    db.supplier.findMany.mockResolvedValue([{ id: 'prov-1', taxId: '30712345678' }]);
    const result = await applyStatementForCompany(
      ctx,
      input([
        row({
          description: 'TRANSF A 30712345678',
          amount: -3000,
          counterpartyTaxId: '30712345678',
          action: { kind: 'NEW', type: 'TRANSFER_OUT', destination: 'PAYMENT_ORDER', accountId: null },
        }),
      ])
    );
    expect(createEntry).not.toHaveBeenCalled();
    expect(db.bankMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'TRANSFER_OUT',
          amount: new Prisma.Decimal(3000),
          pendingDocument: 'PAYMENT_ORDER',
          counterpartyTaxId: '30712345678',
          journalEntryId: null,
        }),
      })
    );
    expect(result.systemBalance).toBe(-2000);
    expect(result.withoutEntry).toBe(0);
    expect(result.pending).toEqual([
      {
        id: 'new2',
        date: parseImportedDate('2026-11-05'),
        description: 'TRANSF A 30712345678',
        amount: 3000,
        kind: 'PAYMENT_ORDER',
        prefill: {
          movementId: 'new2',
          bankAccountId: 'b1',
          amount: 3000,
          date: parseImportedDate('2026-11-05'),
          description: 'TRANSF A 30712345678',
          suggestedPartyId: 'prov-1',
          ownEntryNumber: null,
        },
      },
    ]);
  });

  it('nuevo sin cuenta queda sin asiento y se cuenta', async () => {
    const result = await applyStatementForCompany(
      ctx,
      input([
        row({ amount: -50, action: { kind: 'NEW', type: 'FEE', destination: 'ACCOUNT', accountId: null } }),
        row({ key: 'p1-l1', amount: 70, action: { kind: 'NEW', type: 'DEPOSIT', destination: 'NONE', accountId: null } }),
      ])
    );
    expect(createEntry).not.toHaveBeenCalled();
    expect(result).toMatchObject({ created: 2, withoutEntry: 2, systemBalance: 1020 });
  });

  it('ya registrado concilia sin cambiar saldo', async () => {
    state.movements = [movement({ id: 'm1' })];
    const result = await applyStatementForCompany(
      ctx,
      input([row({ date: '2026-11-06', amount: 2000, action: { kind: 'LINK', movementId: 'm1' } })])
    );
    expect(db.bankMovement.updateMany).toHaveBeenCalledWith({
      where: { id: 'm1', companyId: 'c1', bankAccountId: 'b1', statementId: null },
      data: { statementId: 'st1', reconciled: true, reconciledAt: expect.any(Date), reconciledBy: 'u1' },
    });
    expect(db.bankMovement.create).not.toHaveBeenCalled();
    expect(db.check.updateMany).not.toHaveBeenCalled();
    expect(result).toMatchObject({ reconciled: 1, created: 0, systemBalance: 1000 });
  });

  it('depósito de cheque de terceros lo acredita', async () => {
    state.movements = [
      movement({ id: 'm2', type: 'CHECK', amount: new Prisma.Decimal(1500), check: { id: 'ch1', type: 'THIRD_PARTY', status: 'DEPOSITED' } }),
    ];
    await applyStatementForCompany(ctx, input([row({ amount: 1500, action: { kind: 'LINK', movementId: 'm2' } })]));
    expect(db.check.updateMany).toHaveBeenCalledWith({
      where: { id: 'ch1', companyId: 'c1', type: 'THIRD_PARTY', status: 'DEPOSITED' },
      data: { status: 'CLEARED', clearedAt: expect.any(Date) },
    });
  });

  it('débito de cheque propio: DEBIT, cheque cobrado, sin asiento', async () => {
    state.checks = [{ id: 'ch2', type: 'OWN', status: 'DELIVERED', checkNumber: '00012345', amount: new Prisma.Decimal(800) }];
    const result = await applyStatementForCompany(
      ctx,
      input([row({ description: 'DEBITO CHEQUE 00012345', amount: -800, action: { kind: 'OWN_CHECK', checkId: 'ch2' } })])
    );
    expect(db.bankMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'DEBIT',
          amount: new Prisma.Decimal(800),
          statementId: 'st1',
          reconciled: true,
          journalEntryId: null,
          pendingDocument: null,
        }),
      })
    );
    expect(db.check.updateMany).toHaveBeenCalledWith({
      where: { id: 'ch2', companyId: 'c1', type: 'OWN', status: 'DELIVERED' },
      data: { status: 'CASHED', bankMovementId: 'new2', bankAccountId: 'b1' },
    });
    expect(createEntry).not.toHaveBeenCalled();
    expect(result).toMatchObject({ created: 1, withoutEntry: 0, systemBalance: 200 });
  });

  it('si algo cambió no aplica nada', async () => {
    const scenarios: { setup: () => void; rows: ApplyRow[] }[] = [
      // El movimiento a conciliar ya quedó en otro resumen.
      {
        setup: () => (state.movements = [movement({ id: 'm1', statementId: 'otro' })]),
        rows: [row({ amount: 2000, action: { kind: 'LINK', movementId: 'm1' } })],
      },
      // El movimiento a conciliar ya no existe (o cambió de importe).
      {
        setup: () => (state.movements = [movement({ id: 'm1', amount: new Prisma.Decimal(1999) })]),
        rows: [row({ amount: 2000, action: { kind: 'LINK', movementId: 'm1' } })],
      },
      // El cheque propio ya no está entregado.
      {
        setup: () =>
          (state.checks = [{ id: 'ch2', type: 'OWN', status: 'CASHED', checkNumber: '1', amount: new Prisma.Decimal(800) }]),
        rows: [row({ amount: -800, action: { kind: 'OWN_CHECK', checkId: 'ch2' } })],
      },
      // Mientras se revisaba se registró un movimiento que coincide con un renglón nuevo.
      {
        setup: () =>
          (state.movements = [movement({ id: 'm9', type: 'FEE', amount: new Prisma.Decimal(100), createdAt: new Date() })]),
        rows: [row({ amount: -100, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } })],
      },
    ];

    for (const scenario of scenarios) {
      state.movements = [];
      state.checks = [];
      scenario.setup();
      await expect(applyStatementForCompany(ctx, input(scenario.rows))).rejects.toThrow(CHANGED);
    }
    expect(writes()).toBe(0);
  });

  it('dos comisiones iguales, una ya cargada en otro resumen: aplica la otra', async () => {
    state.movements = [movement({ id: 'm1', type: 'FEE', amount: new Prisma.Decimal(100), statementId: 'anterior' })];
    const rows = [
      // Llegan desordenadas: el cruce usa la posición del renglón en el resumen.
      row({ key: 'p1-l1', amount: -100, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } }),
      row({ key: 'p1-l0', amount: -100, action: { kind: 'SKIP' } }),
    ];
    const result = await applyStatementForCompany(ctx, input(rows));
    expect(result).toMatchObject({ created: 1, reconciled: 0 });
  });

  it('nuevo que ahora coincide con un movimiento cargado antes de subir: rechaza', async () => {
    state.movements = [movement({ id: 'm1', type: 'FEE', amount: new Prisma.Decimal(100), createdAt: BEFORE_UPLOAD })];
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: -100, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } })])
      )
    ).rejects.toThrow(CHANGED);
    expect(writes()).toBe(0);
  });

  it('aplicación parcial con saldo que cierra no pide confirmación', async () => {
    const header = { periodFrom: '2026-11-01', periodTo: '2026-11-30', openingBalance: 1000, closingBalance: 850 };
    const rows = [
      row({ key: 'p1-l0', amount: -100, action: { kind: 'SKIP' } }),
      row({ key: 'p1-l1', amount: -50, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } }),
    ];
    const result = await applyStatementForCompany(ctx, input(rows, { header }));
    expect(result).toMatchObject({ created: 1, systemBalance: 950, statementBalance: 850 });
    expect(db.bankStatement.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ balanceConfirmed: false }) })
    );
  });

  it('renglones omitidos no se escriben', async () => {
    state.movements = [movement({ id: 'm1' })];
    const rows = [
      row({ key: 'p1-l0', date: null, amount: null, description: '', action: { kind: 'SKIP' } }),
      row({ key: 'p1-l1', amount: 2000, action: { kind: 'SKIP' } }),
      row({ key: 'p1-l2', date: '2026-11-20', amount: -30, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } }),
    ];
    const result = await applyStatementForCompany(ctx, input(rows));
    expect(db.bankMovement.create).toHaveBeenCalledTimes(1);
    expect(db.bankMovement.updateMany).not.toHaveBeenCalled();
    expect(db.check.updateMany).not.toHaveBeenCalled();
    expect(result).toMatchObject({ reconciled: 0, created: 1, withoutEntry: 1, systemBalance: 970 });
    expect(state.movements.find((m) => m.id === 'm1')?.statementId).toBeNull();

    await expect(applyStatementForCompany(ctx, input([row({ action: { kind: 'SKIP' } })]))).rejects.toThrow(
      'No hay renglones para aplicar'
    );
  });

  it('saldo que no cierra sin confirmar: rechaza', async () => {
    const rows = [row({ amount: 500, action: { kind: 'NEW', type: 'DEPOSIT', destination: 'NONE', accountId: null } })];
    const header = { periodFrom: null, periodTo: null, openingBalance: 1000, closingBalance: 2000 };
    await expect(applyStatementForCompany(ctx, input(rows, { header }))).rejects.toThrow(
      'El saldo del resumen no cierra: confirmá la diferencia antes de aplicar.'
    );
    expect(writes()).toBe(0);

    const confirmed = await applyStatementForCompany(ctx, input(rows, { header, balanceConfirmed: true }));
    expect(confirmed).toMatchObject({ created: 1, statementBalance: 2000, systemBalance: 1500 });
    expect(db.bankStatement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          balanceConfirmed: true,
          openingBalance: new Prisma.Decimal(1000),
          closingBalance: new Prisma.Decimal(2000),
        }),
      })
    );
  });

  it('tipo incompatible con el signo: rechaza', async () => {
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: 500, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } })])
      )
    ).rejects.toThrow('El tipo de movimiento no corresponde a un ingreso');
    expect(writes()).toBe(0);
  });

  it('destino orden de pago con tipo comisión: rechaza', async () => {
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: -500, action: { kind: 'NEW', type: 'FEE', destination: 'PAYMENT_ORDER', accountId: null } })])
      )
    ).rejects.toThrow('Solo los egresos (extracción, transferencia enviada o débito) pueden generar una orden de pago');
    expect(writes()).toBe(0);
  });

  it('cobro de cliente en un egreso: rechaza', async () => {
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: -500, action: { kind: 'NEW', type: 'DEBIT', destination: 'RECEIPT', accountId: null } })])
      )
    ).rejects.toThrow(UserFacingError);
    expect(writes()).toBe(0);
  });

  it('sin renglones: rechaza', async () => {
    await expect(applyStatementForCompany(ctx, input([]))).rejects.toThrow('No hay renglones para aplicar');
    expect(writes()).toBe(0);
  });

  it('renglón sin importe o sin fecha: rechaza', async () => {
    await expect(applyStatementForCompany(ctx, input([row({ amount: 0 })]))).rejects.toThrow(
      'Hay un renglón sin importe: corregilo antes de aplicar'
    );
    await expect(applyStatementForCompany(ctx, input([row({ date: '31/11/2026' })]))).rejects.toThrow(
      'Hay un renglón sin fecha válida: corregila antes de aplicar'
    );
    expect(writes()).toBe(0);
  });

  it('archivo que no es de la cuenta: rechaza', async () => {
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({})], { uploadKey: `otra-sa/comercial/resumenes-bancarios/123/resumen-${UPLOADED_AT}-ab.pdf` })
      )
    ).rejects.toThrow('El archivo del resumen no es de esta cuenta. Volvé a subirlo.');
    expect(writes()).toBe(0);
  });

  it('período cerrado: devuelve el mensaje del asiento', async () => {
    createEntry.mockRejectedValue(
      new UserFacingError('El período está cerrado hasta el 30/11/2026: no se puede generar el asiento del movimiento')
    );
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: -10, action: { kind: 'NEW', type: 'FEE', destination: 'ACCOUNT', accountId: 'gastos' } })])
      )
    ).rejects.toThrow(
      '05/11/2026 RENGLON: El período está cerrado hasta el 30/11/2026: no se puede generar el asiento del movimiento'
    );
  });

  it('cuenta no imputable: el mensaje nombra el renglón', async () => {
    createEntry.mockRejectedValue(new UserFacingError('La cuenta 1.1.1 CAJA Y BANCOS no es imputable'));
    await expect(
      applyStatementForCompany(
        ctx,
        input([row({ amount: -10, action: { kind: 'NEW', type: 'FEE', destination: 'ACCOUNT', accountId: 'gastos' } })])
      )
    ).rejects.toThrow('05/11/2026 RENGLON: La cuenta 1.1.1 CAJA Y BANCOS no es imputable');
  });

  it('renglón cuyo único candidato quedó retenido por un ambiguo: no se crea como nuevo', async () => {
    state.movements = [
      movement({ id: 'm1', type: 'WITHDRAWAL', amount: new Prisma.Decimal(50), date: parseImportedDate('2026-11-06') as Date }),
      movement({ id: 'm2', type: 'WITHDRAWAL', amount: new Prisma.Decimal(50), date: parseImportedDate('2026-11-04') as Date }),
    ];
    const rows = [
      row({ key: 'p1-l0', date: '2026-11-05', amount: -50, action: { kind: 'SKIP' } }),
      row({ key: 'p1-l1', date: '2026-11-09', amount: -50, action: { kind: 'NEW', type: 'DEBIT', destination: 'NONE', accountId: null } }),
    ];
    await expect(applyStatementForCompany(ctx, input(rows))).rejects.toThrow(CHANGED);
    expect(writes()).toBe(0);
  });

  it('aplicar el mismo resumen dos veces no crea nada nuevo', async () => {
    state.movements = [movement({ id: 'm1' })];
    const rows = [
      row({ key: 'p1-l0', amount: 2000, action: { kind: 'LINK', movementId: 'm1' } }),
      row({ key: 'p1-l1', date: '2026-11-07', amount: -100, action: { kind: 'NEW', type: 'FEE', destination: 'NONE', accountId: null } }),
    ];
    await applyStatementForCompany(ctx, input(rows));
    const writesAfterFirst = writes();
    const movementsAfterFirst = state.movements.length;

    await expect(applyStatementForCompany(ctx, input(rows))).rejects.toThrow(CHANGED);
    // Otra subida del mismo archivo, con la revisión vieja: tampoco duplica.
    const reupload = `acme-sa/comercial/resumenes-bancarios/123/resumen-${UPLOADED_AT + 1}-zz99.pdf`;
    await expect(applyStatementForCompany(ctx, input(rows, { uploadKey: reupload }))).rejects.toThrow(CHANGED);

    expect(writes()).toBe(writesAfterFirst);
    expect(state.movements).toHaveLength(movementsAfterFirst);
    expect(state.statements).toHaveLength(1);
  });
});
