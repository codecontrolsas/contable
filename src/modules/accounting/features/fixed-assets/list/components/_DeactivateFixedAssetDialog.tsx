'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { vehicleTerminationReasonLabels } from '@/shared/utils/mappers';

import { getFixedAssetLabel } from '../../lib/labels';
import {
  deactivateFixedAsset,
  type FixedAssetListItem,
  type FixedAssetTerminationReason,
  reactivateFixedAsset,
} from '../actions.server';
import { FIXED_ASSET_TERMINATION_REASONS } from '../validators';

interface Props {
  asset: FixedAssetListItem | null;
  mode: 'deactivate' | 'reactivate';
  onOpenChange: (open: boolean) => void;
}

export function _DeactivateFixedAssetDialog({ asset, mode, onOpenChange }: Props) {
  const router = useRouter();
  const [reason, setReason] = useState<FixedAssetTerminationReason>('SALE');

  const mutation = useMutation({
    mutationFn: (id: string) =>
      mode === 'deactivate' ? deactivateFixedAsset(id, reason) : reactivateFixedAsset(id),
    onSuccess: () => {
      toast.success(mode === 'deactivate' ? 'Bien dado de baja' : 'Bien reactivado');
      onOpenChange(false);
      router.refresh();
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Error al procesar el bien'),
  });

  const label = asset ? getFixedAssetLabel(asset) : '';
  const generatesEntry = reason === 'SALE' || reason === 'TOTAL_LOSS' || reason === 'RETURN';

  return (
    <AlertDialog open={!!asset} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="fixed-asset-status-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {mode === 'deactivate' ? `¿Dar de baja "${label}"?` : `¿Reactivar "${label}"?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {mode === 'deactivate'
              ? 'El bien deja de amortizarse. Si tiene amortización configurada, la venta, la destrucción total y la devolución generan el asiento de baja.'
              : 'El bien vuelve a figurar como activo. Los asientos de baja ya generados no se revierten.'}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {mode === 'deactivate' && (
          <div className="space-y-2">
            <Label>Motivo de baja</Label>
            <Select
              value={reason}
              onValueChange={(v) => setReason(v as FixedAssetTerminationReason)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FIXED_ASSET_TERMINATION_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {vehicleTerminationReasonLabels[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!generatesEntry && (
              <p className="text-xs text-muted-foreground">
                Con motivo &quot;Otro&quot; no se genera asiento contable.
              </p>
            )}
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              if (asset) mutation.mutate(asset.id);
            }}
            disabled={mutation.isPending}
            className={
              mode === 'deactivate'
                ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : ''
            }
          >
            {mutation.isPending
              ? 'Procesando...'
              : mode === 'deactivate'
                ? 'Dar de baja'
                : 'Reactivar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
