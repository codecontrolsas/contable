'use client';

import type { UseFormReturn } from 'react-hook-form';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { formatCurrency } from '@/shared/utils/formatters';
import { checkPrintedTotal, type TotalCheck } from '../../shared/total-check';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import { useAmountValues } from './_PurchaseTotals';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';

function TotalCheckMessage({ check }: { check: TotalCheck | null }) {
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
          : `Coincide: ajustamos ${formatCurrency(check.difference)} de redondeo.`}
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      Hay {formatCurrency(check.difference)} de diferencia con el total calculado. Revisá las
      líneas y las percepciones.
    </p>
  );
}

interface PrintedTotalProps {
  form: UseFormReturn<PurchaseInvoiceFormInput>;
  isMarked: boolean;
}

/** Total del comprobante junto al calculado; se puede corregir si se leyó mal. */
export function _PrintedTotal({ form, isMarked }: PrintedTotalProps) {
  const check = checkPrintedTotal(useAmountValues(form));

  return (
    <div className="space-y-2" data-review-scope="printedTotal" data-testid="printed-total">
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
                onChange={(event) => field.onChange(event.target.value || undefined)}
              />
            </FormControl>
            <FormMessage className="w-full" />
          </FormItem>
        )}
      />
      <_ReviewHint show={isMarked} />
      <TotalCheckMessage check={check} />
    </div>
  );
}
