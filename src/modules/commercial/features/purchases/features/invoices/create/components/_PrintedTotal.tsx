'use client';

import type { UseFormReturn } from 'react-hook-form';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { checkPrintedTotal } from '../../shared/total-check';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import { useAmountValues } from './_PurchaseTotals';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import { _TotalCheckMessage } from '@/modules/commercial/shared/components/document-reading/_TotalCheckMessage';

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
      <_TotalCheckMessage check={check} reviewHint="Revisá las líneas y las percepciones." />
    </div>
  );
}
