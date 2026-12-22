'use client';

import { useEffect, useMemo } from 'react';
import moment from 'moment';
import { useQuery } from '@tanstack/react-query';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { FormControl, FormField, FormItem, FormLabel } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { getUsdSellRate } from '@/modules/commercial/shared/actions/exchange-rate.server';
import { resolveReceiptItem } from '../../../../shared/receipt-totals';
import type { CreateReceiptFormData, CreateReceiptFormInput } from '../../../../shared/validators';
import type { PendingInvoice } from '../../../../shared/types';

interface Props {
  form: UseFormReturn<CreateReceiptFormInput, unknown, CreateReceiptFormData>;
  index: number;
  invoice: PendingInvoice;
}

const pesos = (value: number) =>
  '$' + value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const foreign = (value: number) => value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Cobro de una factura emitida con referencia en dólares: se cancela en USD al TC del día de cobro.
 * Calcula los pesos a imputar y la diferencia de cambio (ND si sube el dólar, NC si baja).
 */
export function _ForeignItemFields({ form, index, invoice }: Props) {
  const receiptDate = useWatch({ control: form.control, name: 'date' });
  const paymentRate = useWatch({ control: form.control, name: `items.${index}.paymentRate` });
  const foreignAmount = useWatch({ control: form.control, name: `items.${index}.foreignAmount` });
  const day = receiptDate ? moment(receiptDate).format('YYYY-MM-DD') : null;

  const { data: suggested } = useQuery({
    queryKey: ['usd-sell-rate', day],
    queryFn: () => getUsdSellRate(day as string),
    enabled: !!day,
  });

  // Precarga el TC de cobro solo si está vacío
  useEffect(() => {
    if (suggested && !form.getValues(`items.${index}.paymentRate`)) {
      form.setValue(`items.${index}.paymentRate`, String(suggested.rate));
    }
  }, [suggested, form, index]);

  const result = useMemo(() => {
    try {
      return { value: resolveReceiptItem(invoice, { amount: '0', foreignAmount, paymentRate }), error: null };
    } catch (error) {
      return { value: null, error: error instanceof Error ? error.message : 'Datos inválidos' };
    }
  }, [invoice, foreignAmount, paymentRate]);

  // Lo que se imputa y la diferencia los calcula la misma función que usa el servidor
  useEffect(() => {
    form.setValue(`items.${index}.amount`, result.value ? result.value.amount.toFixed(2) : '');
    form.setValue(`items.${index}.exchangeDifference`, result.value ? String(result.value.exchangeDifference ?? 0) : '0');
  }, [result, form, index]);

  const difference = result.value?.exchangeDifference ?? 0;
  const collected = result.value ? result.value.amount + Math.max(difference, 0) : null;

  return (
    <div className="flex-1 space-y-2" data-testid={`receipt-foreign-item-${index}`}>
      <div className="text-xs text-muted-foreground">
        Emitida al TC {pesos(invoice.exchangeRate ?? 0)} · Pendiente {invoice.currency}{' '}
        {foreign(invoice.pendingForeign ?? 0)} ({pesos(invoice.pendingAmount)})
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <FormField
          control={form.control}
          name={`items.${index}.foreignAmount`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs">{invoice.currency} a cancelar</FormLabel>
              <FormControl>
                <Input type="number" step="0.01" placeholder="0.00" {...field} value={field.value ?? ''} />
              </FormControl>
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name={`items.${index}.paymentRate`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs">TC de cobro</FormLabel>
              <FormControl>
                <Input type="number" step="0.01" placeholder="Ej: 1050.50" {...field} value={field.value ?? ''} />
              </FormControl>
            </FormItem>
          )}
        />
      </div>
      {result.error ? (
        <p className="text-xs text-destructive">{result.error}</p>
      ) : (
        collected != null && (
          <p className="text-xs">
            Pesos a cobrar: <span className="font-medium">{pesos(collected)}</span>
            {difference > 0 && ` · Se generará una Nota de Débito por ${pesos(difference)}`}
            {difference < 0 && ` · Se generará una Nota de Crédito por ${pesos(-difference)}`}
          </p>
        )
      )}
      {difference !== 0 && invoice.afipEnabled && !invoice.hasCae && invoice.arcaReady && (
        <p className="text-xs text-amber-600">
          La factura es de un punto de venta electrónico y todavía no tiene CAE: el recibo no se podrá confirmar, porque la nota por diferencia de cambio necesita informar a ARCA una factura autorizada.
        </p>
      )}
      {difference !== 0 && invoice.afipEnabled && !invoice.hasCae && !invoice.arcaReady && (
        <p className="text-xs text-amber-600">
          La factura todavía no tiene CAE: la nota por diferencia de cambio también se generará sin CAE.
        </p>
      )}
    </div>
  );
}
