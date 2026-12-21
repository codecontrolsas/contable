import { ArrowLeft } from 'lucide-react';
import moment from 'moment';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { vehicleTerminationReasonLabels } from '@/shared/utils/mappers';

import { FIXED_ASSETS_PATH } from '../constants';
import { _DepreciationTab } from '../depreciation/components/_DepreciationTab';
import { formatAssetAmount, getFixedAssetLabel } from '../lib/labels';
import { getFixedAssetById } from '../list/actions.server';

interface Props {
  id: string;
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="font-medium">{value || '-'}</p>
    </div>
  );
}

export async function FixedAssetDetail({ id }: Props) {
  const asset = await getFixedAssetById(id);
  if (!asset) notFound();

  const brandModel = [asset.brand?.name, asset.model?.name].filter(Boolean).join(' ');
  const termination = asset.terminationReason
    ? `${vehicleTerminationReasonLabels[asset.terminationReason]}${
        asset.terminationDate ? ` (${moment(asset.terminationDate).format('DD/MM/YYYY')})` : ''
      }`
    : null;

  return (
    <PermissionGuard module="accounting.fixed-assets" action="view" redirect>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button variant="ghost" size="sm" asChild className="w-fit">
            <Link href={FIXED_ASSETS_PATH}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Bienes de uso
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1
              className="text-2xl font-bold tracking-tight sm:text-3xl"
              data-testid="fixed-asset-title"
            >
              {getFixedAssetLabel(asset)}
            </h1>
            <Badge variant={asset.isActive ? 'outline' : 'secondary'}>
              {asset.isActive ? 'Activo' : 'Baja'}
            </Badge>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Datos del bien</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="N° interno" value={asset.internNumber} />
            <Field label="N° de serie" value={asset.serie} />
            <Field
              label="Fecha de alta"
              value={
                asset.acquisitionDate
                  ? moment.utc(asset.acquisitionDate).format('DD/MM/YYYY')
                  : null
              }
            />
            <Field label="Valor de origen" value={formatAssetAmount(asset.price, asset.currency)} />
            <Field label="Centro de costo" value={asset.costCenter?.name} />
            {asset.domain && <Field label="Dominio" value={asset.domain} />}
            {brandModel && <Field label="Marca / Modelo" value={brandModel} />}
            {asset.typeName && <Field label="Tipo" value={asset.typeName} />}
            {termination && <Field label="Baja" value={termination} />}
          </CardContent>
        </Card>

        <_DepreciationTab vehicleId={asset.id} vehiclePrice={asset.price} />
      </div>
    </PermissionGuard>
  );
}
