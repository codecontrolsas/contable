'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { normalizeCuit } from '@/shared/lib/document-ai';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import { createClient } from '@/modules/commercial/features/clients/list/actions.server';
import { newCustomerSchema } from '../shared/validators';
import type { CustomerSelectItem } from '../shared/types';

const customerSelect = { id: true, name: true, taxId: true, email: true } as const;

/**
 * Da de alta el cliente leído de una factura. Si la empresa ya tiene un cliente con ese CUIT
 * (con o sin guiones) devuelve ese mismo, y avisa si el nombre ya lo usa otro cliente.
 */
export async function createCustomerFromReading(
  data: unknown
): Promise<ActionResult<CustomerSelectItem>> {
  await checkPermission('commercial.clients', 'create', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await getActiveCompanyId();
      if (!companyId) throw new UserFacingError('No hay empresa activa');

      const parsed = newCustomerSchema.safeParse(data);
      if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);
      const { name, taxCondition } = parsed.data;
      const digits = parsed.data.taxId ? (normalizeCuit(parsed.data.taxId) ?? '') : '';

      if (digits) {
        const withDashes = `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
        const byTaxId = await prisma.contractor.findFirst({
          where: { companyId, taxId: { in: [digits, withDashes] } },
          select: customerSelect,
        });
        if (byTaxId) return byTaxId;
      }

      const sameName = await prisma.contractor.findFirst({
        where: { companyId, name: { equals: name, mode: 'insensitive' } },
        select: { id: true },
      });
      if (sameName) throw new UserFacingError(`Ya existe un cliente llamado ${name}`);

      const { id } = await createClient({ name, taxId: digits, taxCondition });
      return { id, name, taxId: digits || null, email: null };
    },
    'No se pudo crear el cliente. Probá de nuevo.',
    (error) =>
      logger.error('Error al crear cliente desde una factura leída', {
        data: { error: error instanceof Error ? error.name : typeof error },
      })
  );
}
