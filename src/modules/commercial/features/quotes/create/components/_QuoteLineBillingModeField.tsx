'use client';

import type { UseFormReturn } from 'react-hook-form';
import type { z } from 'zod';
import { FormControl, FormField } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import {
  QUOTE_LINE_BILLING_MODE_LABELS,
  QUOTE_LINE_BILLING_MODES,
  type quoteFormSchema,
} from '../../shared/validators';

type FormInput = z.infer<typeof quoteFormSchema>;

interface FieldProps {
  form: UseFormReturn<FormInput>;
  index: number;
  className?: string;
}

/** Selector Fija / A consumo de una línea de presupuesto */
export function _QuoteLineBillingModeField({ form, index, className }: FieldProps) {
  return (
    <FormField
      control={form.control}
      name={`lines.${index}.billingMode`}
      render={({ field }) => (
        <Select
          value={field.value}
          onValueChange={(value) => {
            field.onChange(value);
            if (value === 'CONSUMPTION') {
              // A consumo: sin cantidad y solo descuento porcentual
              form.setValue(`lines.${index}.quantity`, '');
              form.setValue(`lines.${index}.discountAmount`, '');
            } else if (!form.getValues(`lines.${index}.quantity`)) {
              form.setValue(`lines.${index}.quantity`, '1');
            }
          }}
        >
          <SelectTrigger className={className ?? 'h-7 text-xs'} data-testid={`quote-line-billing-mode-${index}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {QUOTE_LINE_BILLING_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {QUOTE_LINE_BILLING_MODE_LABELS[mode]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

/** Cantidad de la línea: en líneas a consumo muestra "Según consumo" */
export function _QuoteLineQuantityInput({
  form,
  index,
  className,
  isConsumption,
}: FieldProps & { isConsumption: boolean }) {
  if (isConsumption) {
    return (
      <span className="text-xs text-muted-foreground text-right self-center" data-testid={`quote-line-consumption-${index}`}>
        Según consumo
      </span>
    );
  }
  return (
    <FormField
      control={form.control}
      name={`lines.${index}.quantity`}
      render={({ field }) => (
        <FormControl>
          <Input {...field} type="text" inputMode="decimal" placeholder="1" className={className} />
        </FormControl>
      )}
    />
  );
}
