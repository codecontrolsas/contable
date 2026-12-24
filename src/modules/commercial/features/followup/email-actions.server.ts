'use server';

import { getCurrentUserId } from '@/shared/lib/current-user';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { UserFacingError } from '@/shared/utils/action-result';
import { dateFromKey } from '@/shared/lib/followup';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { resolveTargetIds } from '@/modules/commercial/shared/followup/target.server';
import { recordCrmEvent } from '@/modules/commercial/shared/followup/events.server';
import { emailInputSchema, followUpDateSchema, replySummarySchema, type EmailInput } from './validators';
import { assertCompanyRefs, requireCompanyId, rethrowFollowupError } from './helpers.server';
import { revalidateFollowup } from './revalidate.server';

const ALREADY_SENT = 'El correo ya fue marcado como enviado';

const findOwned = async (id: string, companyId: string) => {
  const email = await prisma.crmEmail.findFirst({
    where: { id, companyId },
    select: { id: true, subject: true, status: true, leadId: true, contractorId: true },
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

export async function createEmail(target: FollowupTarget, input: EmailInput): Promise<{ id: string }> {
  await checkPermission('commercial.followup', 'create', { redirect: true });
  try {
    const data = emailInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const createdBy = (await getCurrentUserId()) ?? '';
    const ids = await resolveTargetIds(prisma, companyId, target);
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId, quoteId: data.quoteId });

    const created = await prisma.crmEmail.create({
      data: { companyId, ...ids, ...emailData(data), createdBy },
      select: { id: true },
    });
    revalidateFollowup(ids);
    return created;
  } catch (error) {
    rethrowFollowupError(error, 'Error al guardar el correo', { target });
  }
}

/** Edita un correo por enviar. Una vez enviado o descartado no se modifica. */
export async function updateEmail(id: string, input: EmailInput): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const data = emailInputSchema.parse(input);
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    if (existing.status !== 'PENDING') throw new UserFacingError('Solo se puede editar un correo pendiente');
    await assertCompanyRefs(prisma, companyId, { contactId: data.contactId, quoteId: data.quoteId });

    const { count } = await prisma.crmEmail.updateMany({
      where: { id, companyId, status: 'PENDING' },
      data: emailData(data),
    });
    if (count === 0) throw new UserFacingError('Solo se puede editar un correo pendiente');
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al actualizar el correo', { id });
  }
}

export async function discardEmail(id: string): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
    const companyId = await requireCompanyId();
    const existing = await findOwned(id, companyId);
    const { count } = await prisma.crmEmail.updateMany({
      where: { id, companyId, status: 'PENDING' },
      data: { status: 'DISCARDED' },
    });
    if (count === 0) throw new UserFacingError('Solo se puede descartar un correo pendiente');
    revalidateFollowup(existing);
  } catch (error) {
    rethrowFollowupError(error, 'Error al descartar el correo', { id });
  }
}

/** Marca el correo como enviado, deja el evento y, si hay fecha, el compromiso de seguimiento. */
export async function markEmailSent(id: string, followUpDate: string | null): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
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
  } catch (error) {
    rethrowFollowupError(error, 'Error al marcar el correo como enviado', { id });
  }
}

/** Registra que respondieron un correo enviado y da por cumplidos sus seguimientos pendientes. */
export async function registerEmailReply(id: string, replySummary: string | null): Promise<void> {
  await checkPermission('commercial.followup', 'update', { redirect: true });
  try {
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
  } catch (error) {
    rethrowFollowupError(error, 'Error al registrar la respuesta', { id });
  }
}
