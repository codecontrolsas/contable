'use client';

import { useWatch, type UseFormReturn } from 'react-hook-form';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import { _TotalCheckMessage } from '@/modules/commercial/shared/components/document-reading/_TotalCheckMessage';
import { checkSalePrintedTotal } from '../../shared/issued-invoice';
import type { InvoiceFormInput } from '../../shared/validators';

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
      <_TotalCheckMessage
        check={check}
        currency={currency ?? 'ARS'}
        // En dólares no se ajusta: solo se compara.
        adjusts={currency !== 'USD'}
        reviewHint="Revisá las líneas y los descuentos."
      />
    </div>
  );
}
