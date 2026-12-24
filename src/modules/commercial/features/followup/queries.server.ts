import 'server-only';

import moment from 'moment';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { dateKey } from '@/shared/lib/followup';
import { commitmentSequenceSelect, commitmentSequenceTag } from '@/shared/lib/followup/sequence-tag';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { targetWhere } from '@/modules/commercial/shared/followup/target.server';
import { requireCompanyId, rethrowFollowupError } from './helpers.server';
import type { EntityFollowup, QuoteOption } from './types';

const ACTIVITY_LIMIT = 100;
const DONE_WINDOW_DAYS = 30;

const contactSelect = { select: { id: true, firstName: true, lastName: true } } as const;

type ContactRow = { id: string; firstName: string; lastName: string } | null;

const toContactRef = (contact: ContactRow) =>
  contact ? { id: contact.id, name: `${contact.firstName} ${contact.lastName}`.trim() } : null;

const iso = (date: Date | null) => (date ? date.toISOString() : null);

/** Historial, compromisos y correos de un lead o cliente, listos para el cliente (sin Date de @db.Date). */
export async function getEntityFollowup(
  target: FollowupTarget,
  opts: { opportunityId?: string } = {}
): Promise<EntityFollowup> {
  await checkPermission('commercial.followup', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const owner = {
      companyId,
      ...targetWhere(target),
      ...(opts.opportunityId ? { opportunityId: opts.opportunityId } : {}),
    };
    const doneSince = moment().subtract(DONE_WINDOW_DAYS, 'days').toDate();

    const [activities, commitments, emails] = await Promise.all([
      prisma.crmActivity.findMany({
        where: owner,
        select: {
          id: true, type: true, systemEvent: true, occurredAt: true, summary: true, agreements: true,
          contactId: true, contact: contactSelect, opportunityId: true,
        },
        orderBy: { occurredAt: 'desc' },
        take: ACTIVITY_LIMIT,
      }),
      prisma.crmCommitment.findMany({
        where: { ...owner, OR: [{ status: 'PENDING' }, { status: 'DONE', completedAt: { gte: doneSince } }] },
        select: {
          id: true, description: true, party: true, dueDate: true, status: true, completedAt: true,
          contactId: true, contact: contactSelect, emailId: true, opportunityId: true, ...commitmentSequenceSelect,
        },
        orderBy: { dueDate: 'asc' },
      }),
      prisma.crmEmail.findMany({
        where: { ...owner, status: { not: 'DISCARDED' } },
        select: {
          id: true, toEmail: true, subject: true, body: true, status: true, sendOn: true, sentAt: true,
          repliedAt: true, replySummary: true, contactId: true, contact: contactSelect, quoteId: true, opportunityId: true, createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const emailItems = emails.map((e) => ({
      ...e,
      contact: toContactRef(e.contact),
      sendOn: e.sendOn ? dateKey(e.sendOn) : null,
      sentAt: iso(e.sentAt),
      repliedAt: iso(e.repliedAt),
      createdAt: e.createdAt.toISOString(),
    }));

    return {
      activities: activities.map((a) => ({ ...a, contact: toContactRef(a.contact), occurredAt: a.occurredAt.toISOString() })),
      commitments: commitments.map(({ sequenceStep, sequenceRun, ...c }) => ({
        ...c,
        sequenceTag: commitmentSequenceTag({ sequenceStep, sequenceRun }),
        contact: toContactRef(c.contact),
        dueDate: dateKey(c.dueDate),
        completedAt: iso(c.completedAt),
      })),
      // Los pendientes primero; el orden por fecha de creación se conserva dentro de cada grupo
      emails: [...emailItems.filter((e) => e.status === 'PENDING'), ...emailItems.filter((e) => e.status !== 'PENDING')],
    };
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener el seguimiento', { target });
  }
}

/** Presupuestos de la empresa (lead o cliente) para vincular a un correo. */
export async function getFollowupQuoteOptions(target: FollowupTarget): Promise<QuoteOption[]> {
  await checkPermission('commercial.followup', 'view', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    return await prisma.quote.findMany({
      where: { companyId, ...targetWhere(target) },
      select: { id: true, number: true, status: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  } catch (error) {
    rethrowFollowupError(error, 'Error al obtener los presupuestos', { target });
  }
}
