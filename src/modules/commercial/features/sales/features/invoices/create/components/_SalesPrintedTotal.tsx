'use client';

import { useWatch, type UseFormReturn } from 'react-hook-form';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { formatCurrency } from '@/shared/utils/formatters';
import type { TotalCheck } from '@/modules/commercial/shared/document-reading/types';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import { checkSalePrintedTotal } from '../../shared/issued-invoice';
import type { InvoiceFormInput } from '../../shared/validators';

function TotalCheckMessage({ check, currency }: { check: TotalCheck | null; currency: string }) {
  if (!check) {
    return (
      <p className="text-sm text-muted-foreground">
        No pudimos leer el total impreso. Si lo cargás, lo comparamos con el calculado.
      </p>
    );
  }
  if (check.matches) {
    return (
      <p className="flex items-start gap-1.5 text-sm text-green-700 dark:text-green-400">
        <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
        {check.difference === 0
          ? 'Coincide con el total calculado.'
          : currency === 'ARS'
            ? `Coincide: ajustamos ${formatCurrency(check.difference)} de redondeo.`
            : `Coincide salvo ${formatCurrency(check.difference, currency)} de redondeo.`}
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      Hay {formatCurrency(check.difference, currency)} de diferencia con el total calculado. Revisá
      las líneas y los descuentos.
    </p>
  );
}

interface SalesPrintedTotalProps {
  form: UseFormReturn<InvoiceFormInput>;
  isMarked: boolean;
}

/** Total impreso de la factura leída junto al calculado; se puede corregir si se leyó mal. */
export function _SalesPrintedTotal({ form, isMarked }: SalesPrintedTotalProps) {
  const [voucherType, currency, globalDiscountPercent, globalDiscountAmount, printedTotal, lines] =
    useWatch({
      control: form.control,
      name: ['voucherType', 'currency', 'globalDiscountPercent', 'globalDiscountAmount', 'printedTotal', 'lines'],
    });
  const check = checkSalePrintedTotal({
    voucherType,
    globalDiscountPercent,
    globalDiscountAmount,
    printedTotal,
    lines,
  });

  return (
    <div className="space-y-2 border-t pt-2" data-review-scope="printedTotal" data-testid="printed-total">
      <FormField
        control={form.control}
        name="printedTotal"
        render={({ field }) => (
          <FormItem className="flex flex-wrap items-center justify-between gap-x-4">
            <FormLabel className="text-base text-muted-foreground">Total impreso:</FormLabel>
            <FormControl>
              <Input
                {...field}
                value={field.value ?? ''}
                type="number"
                step="0.01"
                min="0"
                className="w-40 text-right font-mono"
              />
            </FormControl>
            <FormMessage className="w-full" />
          </FormItem>
        )}
      />
      <_ReviewHint show={isMarked} />
      <TotalCheckMessage check={check} currency={currency ?? 'ARS'} />
    </div>
  );
}
