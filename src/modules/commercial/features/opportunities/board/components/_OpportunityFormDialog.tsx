'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import type { Currency } from '@/generated/prisma/enums';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { createOpportunity, updateOpportunity } from '../../actions.server';
import type { OwnerOption } from '../../types';
import { opportunityInputSchema, type OpportunityInput } from '../../validators';
import { OPPORTUNITY_BOARD_QUERY_KEY, OPPORTUNITY_DETAIL_QUERY_KEY } from '../query-keys';
import { _OwnerPicker } from './_OwnerPicker';

const CURRENCIES: Currency[] = ['ARS', 'USD', 'EUR', 'GBP'];

interface Props {
  /** Lead o cliente ya elegido (ficha de la empresa). Sin él se muestra el selector. */
  target?: FollowupTarget;
  /** Si viene, se edita esa oportunidad. */
  opportunity?: { id: string } & OpportunityInput;
  onClose: () => void;
  onSaved?: () => void;
}

export function _OpportunityFormDialog({ target, opportunity, onClose, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [owner, setOwner] = useState<OwnerOption | null>(null);
  const [ownerMissing, setOwnerMissing] = useState(false);
  const form = useForm<OpportunityInput>({
    resolver: zodResolver(opportunityInputSchema),
    defaultValues: {
      name: opportunity?.name ?? '',
      amount: opportunity?.amount ?? null,
      currency: opportunity?.currency ?? 'ARS',
      expectedCloseDate: opportunity?.expectedCloseDate ?? null,
    },
  });
  const needsOwner = !opportunity && !target;

  const onSubmit = async (values: OpportunityInput) => {
    const resolved = target ?? (owner ? { kind: owner.kind, id: owner.id } : null);
    if (!opportunity && !resolved) {
      setOwnerMissing(true);
      return;
    }
    try {
      const result = opportunity
        ? await updateOpportunity(opportunity.id, values)
        : await createOpportunity(resolved as FollowupTarget, values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(opportunity ? 'Oportunidad actualizada' : 'Oportunidad creada');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_BOARD_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_DETAIL_QUERY_KEY }),
      ]);
      onSaved?.();
      onClose();
    } catch {
      toast.error('No se pudo guardar la oportunidad');
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{opportunity ? 'Editar oportunidad' : 'Nueva oportunidad'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {needsOwner && (
              <div className="space-y-2">
                <Label>Lead o cliente</Label>
                <_OwnerPicker
                  value={owner}
                  onChange={(o) => {
                    setOwner(o);
                    setOwnerMissing(false);
                  }}
                />
                {ownerMissing && <p className="text-sm text-destructive">Elegí un lead o un cliente</p>}
              </div>
            )}
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nombre</FormLabel>
                  <FormControl>
                    <Input maxLength={200} placeholder="Ej: Mantenimiento flota 2027" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Monto (opcional)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Moneda</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CURRENCIES.map((cur) => (
                          <SelectItem key={cur} value={cur}>
                            {cur}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="expectedCloseDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Fecha estimada de cierre (opcional)</FormLabel>
                  <FormControl>
                    <Input type="date" value={field.value ?? ''} onChange={(e) => field.onChange(e.target.value || null)} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Guardando…' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
