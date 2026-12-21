'use server';

import moment from 'moment';
import { revalidatePath } from 'next/cache';

import { Prisma } from '@/generated/prisma/client';
import type { DataTableSearchParams } from '@/shared/components/common/DataTable';
import {
  buildSearchWhere,
  parseSearchParams,
  stateToPrismaParams,
} from '@/shared/components/common/DataTable/helpers';
import { getActiveCompanyId } from '@/shared/lib/company';
import { logger } from '@/shared/lib/logger';
import { checkPermission } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';

import {
  createJournalEntryForAssetDisposal,
  createJournalEntryForAssetSale,
} from '../../integrations/equipment';
import { FIXED_ASSETS_PATH } from '../constants';
import {
  FIXED_ASSET_TERMINATION_REASONS,
  type FixedAssetInput,
  fixedAssetInputSchema,
} from './validators';

// ============================================
// TIPOS
// ============================================

export type FixedAssetStatusTab = 'active' | 'inactive';
export type FixedAssetTerminationReason = (typeof FIXED_ASSET_TERMINATION_REASONS)[number];

const listSelect = {
  id: true,
  description: true,
  internNumber: true,
  domain: true,
  serie: true,
  acquisitionDate: true,
  price: true,
  currency: true,
  isActive: true,
  terminationDate: true,
  terminationReason: true,
  costCenter: { select: { id: true, name: true } },
  brand: { select: { name: true } },
  model: { select: { name: true } },
  depreciation: {
    select: { status: true, grossValue: true, totalDepreciated: true, currentBookValue: true },
  },
} satisfies Prisma.VehicleSelect;

type FixedAssetRow = Prisma.VehicleGetPayload<{ select: typeof listSelect }>;

function toListItem(row: FixedAssetRow) {
  return {
    ...row,
    price: row.price === null ? null : Number(row.price),
    depreciation: row.depreciation
      ? {
          status: row.depreciation.status,
          grossValue: Number(row.depreciation.grossValue),
          totalDepreciated: Number(row.depreciation.totalDepreciated),
          currentBookValue: Number(row.depreciation.currentBookValue),
        }
      : null,
  };
}

export type FixedAssetListItem = ReturnType<typeof toListItem>;

// ============================================
// HELPERS
// ============================================

async function requireCompanyId() {
  const companyId = await getActiveCompanyId();
  if (!companyId) throw new Error('No hay empresa activa');
  return companyId;
}

function toDbData(input: FixedAssetInput) {
  return {
    description: input.description,
    internNumber: input.internNumber,
    serie: input.serie,
    acquisitionDate: input.acquisitionDate
      ? moment.utc(input.acquisitionDate, 'YYYY-MM-DD').toDate()
      : null,
    price: input.price,
    currency: input.currency,
    costCenterId: input.costCenterId,
  };
}

async function assertCostCenter(companyId: string, costCenterId: string | null) {
  if (!costCenterId) return;
  const exists = await prisma.costCenter.count({
    where: { id: costCenterId, companyId, isActive: true },
  });
  if (!exists) throw new Error('El centro de costo no existe');
}

function friendlyError(error: unknown, fallback: string): Error {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new Error('Ya existe un bien con ese número interno');
  }
  return error instanceof Error && error.message !== '' ? error : new Error(fallback);
}

// ============================================
// QUERIES
// ============================================

/**
 * Lista paginada de bienes de uso (tabla vehicles) para el DataTable
 */
export async function getFixedAssetsPaginated(
  searchParams: DataTableSearchParams,
  tab: FixedAssetStatusTab = 'active'
) {
  await checkPermission('accounting.fixed-assets', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  try {
    const state = parseSearchParams(searchParams);
    const { skip, take, orderBy } = stateToPrismaParams(state);
    const searchWhere = buildSearchWhere(state.search, [
      'description',
      'internNumber',
      'domain',
      'serie',
    ]);
    const where: Prisma.VehicleWhereInput = {
      companyId,
      isActive: tab === 'active',
      ...searchWhere,
    };

    const [rows, total, activeCount, inactiveCount] = await Promise.all([
      prisma.vehicle.findMany({
        where,
        skip,
        take,
        orderBy: orderBy || [{ acquisitionDate: 'desc' }, { createdAt: 'desc' }],
        select: listSelect,
      }),
      prisma.vehicle.count({ where }),
      prisma.vehicle.count({ where: { companyId, isActive: true } }),
      prisma.vehicle.count({ where: { companyId, isActive: false } }),
    ]);

    return {
      data: rows.map(toListItem),
      total,
      counts: { active: activeCount, inactive: inactiveCount },
    };
  } catch (error) {
    logger.error('Error al obtener bienes de uso', { data: { error, companyId } });
    throw new Error('Error al obtener bienes de uso');
  }
}

/**
 * Detalle de un bien de uso
 */
export async function getFixedAssetById(id: string) {
  await checkPermission('accounting.fixed-assets', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  const row = await prisma.vehicle.findFirst({
    where: { id, companyId },
    select: { ...listSelect, chassis: true, year: true, type: { select: { name: true } } },
  });
  if (!row) return null;

  return {
    ...toListItem(row),
    chassis: row.chassis,
    year: row.year,
    typeName: row.type?.name ?? null,
  };
}

export type FixedAssetDetail = NonNullable<Awaited<ReturnType<typeof getFixedAssetById>>>;

/**
 * Centros de costo activos para el select del formulario
 */
export async function getFixedAssetCostCenters() {
  await checkPermission('accounting.fixed-assets', 'view', { redirect: true });
  const companyId = await requireCompanyId();

  return prisma.costCenter.findMany({
    where: { companyId, isActive: true },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
}

// ============================================
// MUTATIONS
// ============================================

export async function createFixedAsset(rawInput: FixedAssetInput) {
  await checkPermission('accounting.fixed-assets', 'create', { redirect: true });
  const companyId = await requireCompanyId();
  const input = fixedAssetInputSchema.parse(rawInput);

  try {
    await assertCostCenter(companyId, input.costCenterId);
    const asset = await prisma.vehicle.create({
      data: { ...toDbData(input), companyId },
      select: { id: true },
    });
    logger.info('Bien de uso creado', { data: { id: asset.id, companyId } });
    revalidatePath(FIXED_ASSETS_PATH);
    return asset;
  } catch (error) {
    logger.error('Error al crear bien de uso', { data: { error, companyId } });
    throw friendlyError(error, 'Error al crear el bien de uso');
  }
}

export async function updateFixedAsset(id: string, rawInput: FixedAssetInput) {
  await checkPermission('accounting.fixed-assets', 'update', { redirect: true });
  const companyId = await requireCompanyId();
  const input = fixedAssetInputSchema.parse(rawInput);

  try {
    await assertCostCenter(companyId, input.costCenterId);
    const asset = await prisma.vehicle.update({
      where: { id, companyId },
      data: toDbData(input),
      select: { id: true },
    });
    revalidatePath(FIXED_ASSETS_PATH);
    revalidatePath(`${FIXED_ASSETS_PATH}/${id}`);
    return asset;
  } catch (error) {
    logger.error('Error al actualizar bien de uso', { data: { error, id } });
    throw friendlyError(error, 'Error al actualizar el bien de uso');
  }
}

/**
 * Da de baja un bien. Venta y pérdida total/devolución generan el asiento de baja
 * (si el bien tiene depreciación configurada) y la depreciación queda completada.
 */
export async function deactivateFixedAsset(id: string, reason: FixedAssetTerminationReason) {
  await checkPermission('accounting.fixed-assets', 'delete', { redirect: true });
  const companyId = await requireCompanyId();
  if (!FIXED_ASSET_TERMINATION_REASONS.includes(reason)) throw new Error('Motivo de baja inválido');

  try {
    await prisma.$transaction(async (tx) => {
      await tx.vehicle.update({
        where: { id, companyId, isActive: true },
        data: { isActive: false, terminationDate: new Date(), terminationReason: reason },
      });

      if (reason === 'SALE') {
        await createJournalEntryForAssetSale(id, companyId, tx);
      } else if (reason === 'TOTAL_LOSS' || reason === 'RETURN') {
        await createJournalEntryForAssetDisposal(id, companyId, tx);
      }

      await tx.vehicleDepreciation.updateMany({
        where: { vehicleId: id },
        data: { status: 'COMPLETED' },
      });
    });
    revalidatePath(FIXED_ASSETS_PATH);
    revalidatePath(`${FIXED_ASSETS_PATH}/${id}`);
    return { success: true };
  } catch (error) {
    logger.error('Error al dar de baja bien de uso', { data: { error, id } });
    throw friendlyError(error, 'Error al dar de baja el bien de uso');
  }
}

/**
 * Reactiva un bien dado de baja. No revierte asientos ya generados.
 */
export async function reactivateFixedAsset(id: string) {
  await checkPermission('accounting.fixed-assets', 'update', { redirect: true });
  const companyId = await requireCompanyId();

  try {
    await prisma.vehicle.update({
      where: { id, companyId, isActive: false },
      data: { isActive: true, terminationDate: null, terminationReason: null },
    });
    revalidatePath(FIXED_ASSETS_PATH);
    revalidatePath(`${FIXED_ASSETS_PATH}/${id}`);
    return { success: true };
  } catch (error) {
    logger.error('Error al reactivar bien de uso', { data: { error, id } });
    throw friendlyError(error, 'Error al reactivar el bien de uso');
  }
}
