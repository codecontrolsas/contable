'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';

import {
  createFixedAsset,
  type FixedAssetListItem,
  getFixedAssetCostCenters,
  updateFixedAsset,
} from '../actions.server';
import {
  FIXED_ASSET_CURRENCIES,
  type FixedAssetFormData,
  fixedAssetFormSchema,
  formToFixedAssetInput,
} from '../validators';

const NO_COST_CENTER = '__none__';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset?: FixedAssetListItem | null;
}

function toFormValues(asset?: FixedAssetListItem | null): FixedAssetFormData {
  return {
    description: asset?.description ?? '',
    internNumber: asset?.internNumber ?? '',
    serie: asset?.serie ?? '',
    acquisitionDate: asset?.acquisitionDate
      ? new Date(asset.acquisitionDate).toISOString().slice(0, 10)
      : '',
    price: asset?.price != null ? String(asset.price) : '',
    currency: asset?.currency ?? 'ARS',
    costCenterId: asset?.costCenter?.id ?? '',
  };
}

export function _FixedAssetFormModal({ open, onOpenChange, asset }: Props) {
  const router = useRouter();
  const isEditing = !!asset;

  const { data: costCenters = [] } = useQuery({
    queryKey: ['fixedAssetCostCenters'],
    queryFn: () => getFixedAssetCostCenters(),
    enabled: open,
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FixedAssetFormData>({
    resolver: zodResolver(fixedAssetFormSchema),
    defaultValues: toFormValues(asset),
  });

  useEffect(() => {
    if (open) reset(toFormValues(asset));
  }, [open, asset, reset]);

  const mutation = useMutation({
    mutationFn: (data: FixedAssetFormData) => {
      const input = formToFixedAssetInput(data);
      return asset ? updateFixedAsset(asset.id, input) : createFixedAsset(input);
    },
    onSuccess: () => {
      toast.success(isEditing ? 'Bien de uso actualizado' : 'Bien de uso creado');
      onOpenChange(false);
      router.refresh();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Error al guardar el bien de uso');
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="fixed-asset-form-modal">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Editar bien de uso' : 'Nuevo bien de uso'}</DialogTitle>
          <DialogDescription>
            Registrá el bien y su valor de origen. La amortización se configura desde el detalle.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit((data) => mutation.mutate(data))} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fa-description">Descripción *</Label>
            <Input
              id="fa-description"
              placeholder="Ej: Notebook Dell Latitude"
              {...register('description')}
            />
            {errors.description && (
              <p className="text-sm text-destructive">{errors.description.message}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fa-intern">N° interno</Label>
              <Input id="fa-intern" placeholder="Ej: BU-001" {...register('internNumber')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fa-serie">N° de serie</Label>
              <Input id="fa-serie" {...register('serie')} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fa-date">Fecha de alta</Label>
              <Input id="fa-date" type="date" max="9999-12-31" {...register('acquisitionDate')} />
            </div>
            <div className="space-y-2">
              <Label>Centro de costo</Label>
              <Controller
                control={control}
                name="costCenterId"
                render={({ field }) => (
                  <Select
                    value={field.value || NO_COST_CENTER}
                    onValueChange={(v) => field.onChange(v === NO_COST_CENTER ? '' : v)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Sin centro de costo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_COST_CENTER}>Sin centro de costo</SelectItem>
                      {costCenters.map((cc) => (
                        <SelectItem key={cc.id} value={cc.id}>
                          {cc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="grid grid-cols-[1fr_7rem] gap-4">
            <div className="space-y-2">
              <Label htmlFor="fa-price">Valor de origen</Label>
              <Input id="fa-price" inputMode="decimal" placeholder="0,00" {...register('price')} />
              {errors.price && <p className="text-sm text-destructive">{errors.price.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Moneda</Label>
              <Controller
                control={control}
                name="currency"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FIXED_ASSET_CURRENCIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending} data-testid="fixed-asset-submit">
              {mutation.isPending ? 'Guardando...' : isEditing ? 'Guardar cambios' : 'Crear bien'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
