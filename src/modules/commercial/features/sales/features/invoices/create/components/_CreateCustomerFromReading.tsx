'use client';

import { useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { customerTaxConditionLabels } from '@/shared/utils/mappers';
import { _OptionSelect } from '@/modules/commercial/shared/components/document-reading/_OptionSelect';
import {
  _QuickCreateDialog,
  type QuickCreateTexts,
} from '@/modules/commercial/shared/components/document-reading/_QuickCreateDialog';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import type { NewCustomerData } from '../../shared/sale-from-reading';
import type { CustomerSelectItem } from '../../shared/types';
import { newCustomerSchema } from '../../shared/validators';
import { createCustomerFromReading } from '../customer-actions.server';

type NewCustomerInput = z.infer<typeof newCustomerSchema>;

const TAX_CONDITIONS = Object.entries(customerTaxConditionLabels);

const TEXTS: QuickCreateTexts = {
  action: 'Crear cliente',
  created: 'Cliente creado',
  failed: 'No se pudo crear el cliente. Probá de nuevo.',
};

interface CreateCustomerFromReadingProps {
  customer: NewCustomerData;
  onCreated: (customer: CustomerSelectItem) => void;
}

/** Alta rápida del cliente con los datos leídos, para confirmar o corregir. */
export function _CreateCustomerFromReading({ customer, onCreated }: CreateCustomerFromReadingProps) {
  const defaultValues: DefaultValues<NewCustomerInput> = {
    name: customer.name,
    taxId: customer.taxId,
    taxCondition: customer.taxCondition ?? undefined,
  };
  const form = useForm<NewCustomerInput>({
    resolver: zodResolver(newCustomerSchema),
    defaultValues,
  });

  return (
    <_QuickCreateDialog
      form={form}
      texts={TEXTS}
      create={createCustomerFromReading}
      onCreated={onCreated}
    >
      <FormField
        control={form.control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Nombre o razón social *</FormLabel>
            <FormControl>
              <Input {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="taxId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>CUIT</FormLabel>
            <FormControl>
              <Input {...field} className="font-mono" placeholder="Opcional" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="taxCondition"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Condición frente al IVA *</FormLabel>
            <_OptionSelect value={field.value ?? ''} options={TAX_CONDITIONS} onChange={field.onChange} />
            <_ReviewHint show={!customer.taxCondition && !field.value} />
            <FormMessage />
          </FormItem>
        )}
      />
    </_QuickCreateDialog>
  );
}
