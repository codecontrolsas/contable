'use client';

import { useEffect } from 'react';
import moment from 'moment';
import { useQuery } from '@tanstack/react-query';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Input } from '@/shared/components/ui/input';
import { getUsdSellRate } from '@/modules/commercial/shared/actions/exchange-rate.server';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import type { InvoiceFormInput } from '../../shared/validators';

interface Props {
  form: UseFormReturn<InvoiceFormInput>;
  /** Precargar la cotización del día (no en una factura ya emitida: se usa la impresa). */
  suggestRate?: boolean;
  /** Solo en una factura leída: la moneda o el tipo de cambio están para revisar. */
  isMarked?: boolean;
}

/**
 * Moneda de referencia de la factura. Con Dólares los precios se cargan en USD y se
 * convierten a pesos al TC de emisión (la factura se emite y se informa a ARCA en pesos).
 */
export function _InvoiceCurrencyFields({ form, suggestRate = true, isMarked }: Props) {
  const currency = useWatch({ control: form.control, name: 'currency' });
  const issueDate = useWatch({ control: form.control, name: 'issueDate' });
  const day = issueDate ? moment(issueDate).format('YYYY-MM-DD') : null;

  const { data: suggested, isFetched } = useQuery({
    queryKey: ['usd-sell-rate', day],
    queryFn: () => getUsdSellRate(day as string),
    enabled: currency === 'USD' && !!day,
  });

  // Precarga el TC solo si el usuario no escribió uno
  useEffect(() => {
    if (suggestRate && currency === 'USD' && suggested && !form.getValues('exchangeRate')) {
      form.setValue('exchangeRate', String(suggested.rate), { shouldValidate: true });
    }
  }, [suggestRate, currency, suggested, form]);
  const reviewScope = isMarked === undefined ? undefined : 'currency';

  return (
    <>
      <FormField
        control={form.control}
        name="currency"
        render={({ field }) => (
          <FormItem data-review-scope={reviewScope}>
            <FormLabel>Moneda de los precios</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger data-testid="invoice-currency">
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="ARS">Pesos</SelectItem>
                <SelectItem value="USD">Dólares (se factura en pesos al TC del día)</SelectItem>
              </SelectContent>
            </Select>
            <_ReviewHint show={isMarked ?? false} />
            <FormMessage />
          </FormItem>
        )}
      />

      {currency === 'USD' && (
        <FormField
          control={form.control}
          name="exchangeRate"
          render={({ field }) => (
            <FormItem data-review-scope={reviewScope}>
              <FormLabel>Tipo de cambio de emisión</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Ej: 1050.50"
                  data-testid="invoice-exchange-rate"
                />
              </FormControl>
              <p className="text-sm text-muted-foreground">
                {suggested
                  ? `Dólar vendedor del ${moment(suggested.date).format('DD/MM/YYYY')}: $${suggested.rate.toLocaleString('es-AR')}`
                  : isFetched
                    ? 'No hay cotización cargada en Contabilidad → Tipos de cambio. Ingresala a mano.'
                    : null}
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
      )}
    </>
  );
}
