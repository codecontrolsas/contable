import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  pos: { id: 'pos-1', companyId: 'company-1', number: 3, afipEnabled: false } as {
    id: string;
    companyId: string;
    number: number;
    afipEnabled: boolean;
  },
  drafts: 0,
  credentials: 1,
  lastWhere: null as unknown,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/shared/lib/permissions', () => ({ checkPermission: vi.fn() }));
vi.mock('@/shared/lib/current-user', () => ({ getCurrentUserId: vi.fn(async () => 'user-1') }));
vi.mock('@/shared/lib/company', () => ({ getActiveCompanyId: vi.fn(async () => 'company-1') }));
vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }));
vi.mock('@/shared/lib/prisma', () => ({
  prisma: {
    salesPointOfSale: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string; number?: number } }) =>
        where.number !== undefined ? null : db.pos
      ),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: object }) => ({ id: 'pos-new', ...data })),
      update: vi.fn(async ({ data }: { data: object }) => ({ ...db.pos, ...data })),
    },
    salesInvoice: {
      count: vi.fn(async (args: unknown) => {
        db.lastWhere = args;
        return db.drafts;
      }),
    },
    arcaCredential: { count: vi.fn(async () => db.credentials) },
  },
}));

import { countNumberedVouchers, createPointOfSale, updatePointOfSale } from './actions.server';

const input = (afipEnabled: boolean) => ({ number: '3', name: 'Caja', isActive: true, afipEnabled });

describe('updatePointOfSale con facturación electrónica', () => {
  beforeEach(() => {
    db.pos.afipEnabled = false;
    db.drafts = 0;
    db.credentials = 1;
  });

  it('rechaza cambiar afipEnabled si hay borradores sin CAE (los borradores de venta se anulan, no se eliminan)', async () => {
    db.drafts = 2;
    await expect(updatePointOfSale('pos-1', input(true))).rejects.toThrow(
      'Confirmá o anulá los borradores de este punto de venta antes de cambiar la facturación electrónica'
    );
    expect(db.lastWhere).toMatchObject({
      where: { pointOfSaleId: 'pos-1', status: 'DRAFT', cae: null },
    });
  });

  it('permite cambiar afipEnabled sin borradores', async () => {
    await expect(updatePointOfSale('pos-1', input(true))).resolves.toMatchObject({ afipEnabled: true });
  });

  it('no consulta borradores si afipEnabled no cambia', async () => {
    db.drafts = 5;
    await expect(updatePointOfSale('pos-1', input(false))).resolves.toBeDefined();
  });

  it('rechaza habilitar ARCA sin credencial activa', async () => {
    db.credentials = 0;
    await expect(updatePointOfSale('pos-1', input(true))).rejects.toThrow(
      'Configurá una credencial de ARCA activa antes de habilitar la facturación electrónica'
    );
  });

  it('permite deshabilitar ARCA aunque no haya credencial', async () => {
    db.pos.afipEnabled = true;
    db.credentials = 0;
    await expect(updatePointOfSale('pos-1', input(false))).resolves.toMatchObject({ afipEnabled: false });
  });
});

describe('createPointOfSale con facturación electrónica', () => {
  it('rechaza habilitar ARCA sin credencial activa', async () => {
    db.credentials = 0;
    await expect(createPointOfSale(input(true))).rejects.toThrow(
      'Configurá una credencial de ARCA activa antes de habilitar la facturación electrónica'
    );
  });

  it('crea un punto de venta manual sin credencial', async () => {
    db.credentials = 0;
    await expect(createPointOfSale(input(false))).resolves.toMatchObject({ afipEnabled: false });
  });
});

describe('countNumberedVouchers', () => {
  it('cuenta los comprobantes con número del punto de venta (aviso al habilitar la facturación electrónica)', async () => {
    db.drafts = 7;
    await expect(countNumberedVouchers('pos-1')).resolves.toBe(7);
    expect(db.lastWhere).toEqual({ where: { pointOfSaleId: 'pos-1', companyId: 'company-1', number: { not: null } } });
  });
});
