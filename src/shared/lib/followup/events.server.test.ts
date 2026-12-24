import { describe, expect, it, vi } from 'vitest';
import type { FollowupDb } from './events.server';

vi.mock('server-only', () => ({}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: {} }));

const { recordCrmEvent } = await import('./events.server');

function makeDb() {
  const create = vi.fn(async () => ({}));
  return { db: { crmActivity: { create } } as unknown as FollowupDb, create };
}

describe('recordCrmEvent', () => {
  it('crea una actividad SYSTEM con el evento y la fecha actual', async () => {
    const { db, create } = makeDb();
    await recordCrmEvent(db, {
      companyId: 'c1',
      leadId: 'l1',
      event: 'QUOTE_SENT',
      summary: 'Presupuesto enviado',
      quoteId: 'q1',
      createdBy: 'u1',
    });
    expect(create).toHaveBeenCalledTimes(1);
    const data = (create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).toMatchObject({
      companyId: 'c1',
      leadId: 'l1',
      contractorId: null,
      type: 'SYSTEM',
      systemEvent: 'QUOTE_SENT',
      summary: 'Presupuesto enviado',
      quoteId: 'q1',
      emailId: null,
      createdBy: 'u1',
    });
    expect(data.occurredAt).toBeInstanceOf(Date);
  });

  it('no crea nada si no hay lead ni cliente', async () => {
    const { db, create } = makeDb();
    await recordCrmEvent(db, {
      companyId: 'c1',
      event: 'QUOTE_SENT',
      summary: 'Presupuesto enviado',
      createdBy: 'u1',
    });
    await recordCrmEvent(db, {
      companyId: 'c1',
      leadId: null,
      contractorId: null,
      event: 'QUOTE_SENT',
      summary: 'x',
      createdBy: 'u1',
    });
    expect(create).not.toHaveBeenCalled();
  });
});
