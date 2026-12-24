'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useWatch, type Control, type UseFormSetValue } from 'react-hook-form';
import type { z } from 'zod';

import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { getOpportunitiesForQuote } from '../helpers.server';
import type { quoteFormSchema } from '../../shared/validators';

type FormInput = z.infer<typeof quoteFormSchema>;
const NONE = 'none';

interface Props {
  control: Control<FormInput>;
  setValue: UseFormSetValue<FormInput>;
}

/**
 * Campo opcional "Oportunidad" del presupuesto: oportunidades abiertas del lead o cliente elegido.
 * Se oculta sin destinatario o sin permiso para ver oportunidades, y se limpia al cambiar de destinatario.
 */
export function _QuoteOpportunityField({ control, setValue }: Props) {
  const recipientType = useWatch({ control, name: 'recipientType' });
  const customerId = useWatch({ control, name: 'customerId' });
  const leadId = useWatch({ control, name: 'leadId' });
  const current = useWatch({ control, name: 'opportunityId' }) ?? '';
  // La oportunidad con la que se abrió el formulario (edición): se incluye en las opciones aunque esté cerrada.
  // Es fija para que elegir otra opción no cambie la clave de la consulta ni desmonte el campo.
  const initialOpportunityId = useRef(current).current;

  const target =
    recipientType === 'lead' && leadId
      ? ({ kind: 'lead', id: leadId } as const)
      : recipientType === 'customer' && customerId
        ? ({ kind: 'client', id: customerId } as const)
        : null;
  const targetKey = target ? `${target.kind}:${target.id}` : '';

  const previousKey = useRef(targetKey);
  useEffect(() => {
    if (previousKey.current !== targetKey) {
      previousKey.current = targetKey;
      setValue('opportunityId', '');
    }
  }, [targetKey, setValue]);

  const { data: options } = useQuery({
    queryKey: ['quote-opportunities', targetKey, initialOpportunityId],
    queryFn: () => getOpportunitiesForQuote(target as NonNullable<typeof target>, initialOpportunityId || undefined),
    enabled: !!target,
  });

  if (!target || !options) return null;

  return (
    <FormField
      control={control}
      name="opportunityId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Oportunidad (opcional)</FormLabel>
          <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? '' : v)}>
            <FormControl>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value={NONE}>Sin oportunidad</SelectItem>
              {options.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
