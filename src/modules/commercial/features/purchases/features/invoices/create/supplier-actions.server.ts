'use server';

import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { toActionResult, UserFacingError, type ActionResult } from '@/shared/utils/action-result';
import type { SupplierStatus } from '@/generated/prisma/enums';
import { createSupplier } from '@/modules/commercial/features/suppliers/features/list/actions.server';
import type { SupplierSelectItem } from '../list/actions.server';
import { newSupplierSchema, type NewSupplierInput } from './supplier.validators';

const EXISTING_SUPPLIER_MESSAGES: Record<SupplierStatus, string> = {
  ACTIVE: 'Ya existe un proveedor con ese CUIT. Elegilo en la lista de proveedores.',
  INACTIVE:
    'Ya existe un proveedor con ese CUIT, pero está inactivo. Reactivalo desde Proveedores.',
  BLOCKED: 'Ya existe un proveedor con ese CUIT, pero está bloqueado. Revisalo desde Proveedores.',
};

/**
 * Da de alta el proveedor leído de una factura. Busca antes el CUIT en la empresa activa porque
 * en producción Next oculta el mensaje que lanza `createSupplier`.
 */
export async function createSupplierFromReading(
  input: NewSupplierInput
): Promise<ActionResult<SupplierSelectItem>> {
  await checkPermission('commercial.suppliers', 'create', { redirect: true });

  return toActionResult(
    async () => {
      const companyId = await getActiveCompanyId();
      if (!companyId) throw new UserFacingError('No hay empresa activa');

      const parsed = newSupplierSchema.safeParse(input);
      if (!parsed.success) throw new UserFacingError(parsed.error.issues[0].message);

      const digits = parsed.data.taxId.replace(/-/g, '');
      const withDashes = `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
      const existing = await prisma.supplier.findFirst({
        where: { companyId, taxId: { in: [digits, withDashes] } },
        select: { status: true },
      });
      if (existing) throw new UserFacingError(EXISTING_SUPPLIER_MESSAGES[existing.status]);

      const { id, code, businessName, tradeName, taxId, taxCondition } = await createSupplier(
        parsed.data
      );
      return { id, code, businessName, tradeName, taxId, taxCondition };
    },
    'No se pudo crear el proveedor. Probá de nuevo.',
    (error) =>
      logger.error('Error al crear proveedor desde una factura leída', {
        data: { error: error instanceof Error ? error.name : typeof error },
      })
  );
}
