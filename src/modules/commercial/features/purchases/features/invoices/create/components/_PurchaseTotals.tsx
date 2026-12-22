'use client';

import type { ReactNode } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Card } from '@/shared/components/ui/card';
import { Separator } from '@/shared/components/ui/separator';
import { formAmounts } from '../../shared/form-amounts';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';

type PurchaseInvoiceForm = UseFormReturn<PurchaseInvoiceFormInput>;

const formatCurrency = (value: number) =>
  `$${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const AMOUNT_FIELDS = ['lines', 'perceptions', 'untypedTaxes', 'printedTotal'] as const;

/**
 * Valores del formulario que definen los importes. `useWatch` solo dispara el render: lo
 * que entrega puede ser anterior al borrado de los importes impresos, que ocurre durante
 * el mismo aviso de cambio. Por eso se leen con `getValues`.
 */
export function useAmountValues(form: PurchaseInvoiceForm): Partial<PurchaseInvoiceFormInput> {
  useWatch({ control: form.control, name: AMOUNT_FIELDS });
  const [lines, perceptions, untypedTaxes, printedTotal] = form.getValues(AMOUNT_FIELDS);
  return { lines, perceptions, untypedTaxes, printedTotal };
}

export function _PurchaseLineTotals({ form, index }: { form: PurchaseInvoiceForm; index: number }) {
  // Una línea recién agregada puede no estar todavía en los valores observados.
  const line = formAmounts(useAmountValues(form)).lines[index] ?? { subtotal: 0, vatAmount: 0, total: 0 };

  return (
    <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 pt-1 font-mono text-sm text-muted-foreground">
      <span>Neto: {formatCurrency(line.subtotal)}</span>
      <span>IVA: {formatCurrency(line.vatAmount)}</span>
      <span className="font-semibold text-foreground">Total: {formatCurrency(line.total)}</span>
    </div>
  );
}

interface PurchaseTotalsProps {
  form: PurchaseInvoiceForm;
  label?: string;
  /** Contenido debajo del total. */
  children?: ReactNode;
}

export function _PurchaseTotals({ form, label = 'Total:', children }: PurchaseTotalsProps) {
  const values = useAmountValues(form);
  const amounts = formAmounts(values);

  const rows = [
    { label: 'Neto gravado', value: amounts.netTaxed },
    { label: 'No gravado', value: amounts.netNonTaxed },
    { label: 'Exento', value: amounts.netExempt },
    { label: 'IVA', value: amounts.vatAmount },
    { label: 'Percepciones', value: formAmounts({ perceptions: values.perceptions }).otherTaxes },
    { label: 'Otros tributos', value: formAmounts({ untypedTaxes: values.untypedTaxes }).otherTaxes },
  ].filter((row) => row.value !== 0);

  return (
    <Card className="p-6">
      <h3 className="text-lg font-semibold mb-4">Totales</h3>
      <div className="space-y-2" data-testid="purchase-totals">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4">
            <span className="text-muted-foreground">{row.label}:</span>
            <span className="font-mono">{formatCurrency(row.value)}</span>
          </div>
        ))}
        {rows.length > 0 && <Separator />}
        <div className="flex justify-between gap-4 text-lg font-semibold">
          <span>{label}</span>
          <span className="font-mono">{formatCurrency(amounts.total)}</span>
        </div>
        {children}
      </div>
    </Card>
  );
}
