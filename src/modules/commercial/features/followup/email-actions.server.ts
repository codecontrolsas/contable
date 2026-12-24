'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { dateFromKey } from '@/shared/lib/followup';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { emailInputSchema, followUpDateSchema, replySummarySchema, type EmailInput } from './validators';
import { assertCompanyRefs, followupResult, requireCompanyId } from './helpers.server';
import { revalidateFollowup } from './revalidate.server';

const ALREADY_SENT = 'El correo ya fue marcado como enviado';

const findOwned = async (id: string, companyId: string) => {
  const email = await prisma.crmEmail.findFirst({
    where: { id, companyId },
    select: { id: true, subject: true, status: true, leadId: true, contractorId: true, opportunityId: true },
  });
  if (!email) throw new UserFacingError('Correo no encontrado');
  return email;
};

const emailData = (data: ReturnType<typeof emailInputSchema.parse>) => ({
  contactId: data.contactId ?? null,
  toEmail: data.toEmail || null,
  subject: data.subject,
  body: data.body,
  sendOn: data.sendOn ? dateFromKey(data.sendOn) : null,
  quoteId: data.quoteId ?? null,
});

/** undefined = conservar la oportunidad actual (solo update); ''/null = desvincular; uuid = vincular. */
const opportunityChange = (data: ReturnType<typeof emailInputSchema.parse>) =>
  data.opportunityId === undefined ? undefined : data.opportunityId || null;

export async function createEmail(target: FollowupTarget, input: EmailInput): Promise<ActionResult<{ id: string }>> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  return followupResult(async () => {
    const data = emailInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const ids = await resolveTargetIds(prisma, companyId, target);
    await assertCompanyRefs(prisma, companyId, {
      contactId: data.contactId,
      quoteId: data.quoteId,
      opportunityId: data.opportunityId,
      owner: ids,
    });

    const created = await prisma.crmEmail.create({
      data: { companyId, ...ids, ...emailData(data), opportunityId: data.opportunityId || null, createdBy },
      select: { id: true },
    });
    revalidateFollowup(ids);
    return created;
  }, 'Error al guardar el correo', { target });
}

/** Edita un correo por enviar. Una vez enviado o descartado no se modifica. */
export async function updateEmail(id: string, input: EmailInput): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const data = emailInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.status !== 'PENDING') throw new UserFacingError('Solo se puede editar un correo pendiente');
    await assertCompanyRefs(prisma, companyId, {
      contactId: data.contactId,
      quoteId: data.quoteId,
      opportunityId: opportunityChange(data),
      owner: existing,
    });

    const { count } = await prisma.crmEmail.updateMany({
      where: { id, companyId, status: 'PENDING' },
      data: { ...emailData(data), ...(opportunityChange(data) !== undefined && { opportunityId: opportunityChange(data) }) },
    });
    if (count === 0) throw new UserFacingError('Solo se puede editar un correo pendiente');
    revalidateFollowup(existing);
  }, 'Error al actualizar el correo', { id });
}

export async function discardEmail(id: string): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const { count } = await prisma.crmEmail.updateMany({
      where: { id, companyId, status: 'PENDING' },
      data: { status: 'DISCARDED' },
    });
    if (count === 0) throw new UserFacingError('Solo se puede descartar un correo pendiente');
    revalidateFollowup(existing);
  }, 'Error al descartar el correo', { id });
}

/** Marca el correo como enviado, deja el evento y, si hay fecha, el compromiso de seguimiento. */
export async function markEmailSent(id: string, followUpDate: string | null): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const followUp = followUpDateSchema.parse(followUpDate);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.status !== 'PENDING') throw new UserFacingError(ALREADY_SENT);
    const createdBy = (await getCurrentUserId()) ?? '';

    await prisma.$transaction(async (tx) => {
      // El cambio de estado condicionado evita doble envío por llamadas simultáneas
      const { count } = await tx.crmEmail.updateMany({
        where: { id, companyId, status: 'PENDING' },
        data: { status: 'SENT', sentAt: new Date() },
      });
      if (count === 0) throw new UserFacingError(ALREADY_SENT);

      await recordCrmEvent(tx, {
        companyId,
        leadId: existing.leadId,
        contractorId: existing.contractorId,
        opportunityId: existing.opportunityId,
        event: 'EMAIL_SENT',
        summary: `Correo enviado: ${existing.subject}`,
        emailId: id,
        createdBy,
      });
      if (followUp) {
        await tx.crmCommitment.create({
          data: {
            companyId,
            leadId: existing.leadId,
            contractorId: existing.contractorId,
            opportunityId: existing.opportunityId,
            description: `Seguimiento: ${existing.subject}`,
            party: 'US',
            dueDate: dateFromKey(followUp),
            emailId: id,
            createdBy,
          },
        });
      }
    });
    revalidateFollowup(existing);
  }, 'Error al marcar el correo como enviado', { id });
}

/** Registra que respondieron un correo enviado y da por cumplidos sus seguimientos pendientes. */
export async function registerEmailReply(id: string, replySummary: string | null): Promise<ActionResult<void>> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  return followupResult(async () => {
    const summary = replySummarySchema.parse(replySummary) || null;
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const notSent = 'Solo se puede registrar la respuesta de un correo enviado';
    if (existing.status !== 'SENT') throw new UserFacingError(notSent);
    const createdBy = (await getCurrentUserId()) ?? '';
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const { count } = await tx.crmEmail.updateMany({
        where: { id, companyId, status: 'SENT' },
        data: { status: 'REPLIED', repliedAt: now, replySummary: summary },
      });
      if (count === 0) throw new UserFacingError(notSent);

      await tx.crmActivity.create({
        data: {
          companyId,
          leadId: existing.leadId,
          contractorId: existing.contractorId,
          type: 'SYSTEM',
          systemEvent: 'EMAIL_REPLIED',
          summary: `Respondieron: ${existing.subject}`,
          agreements: summary,
          emailId: id,
          opportunityId: existing.opportunityId,
          occurredAt: now,
          createdBy,
        },
      });
      await tx.crmCommitment.updateMany({
        where: { companyId, emailId: id, status: 'PENDING' },
        data: { status: 'DONE', completedAt: now },
      });
    });
    revalidateFollowup(existing);
  }, 'Error al registrar la respuesta', { id });
}
