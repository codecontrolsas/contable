'use client';

import { useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { SUPPLIER_TAX_CONDITION_LABELS } from '@/modules/commercial/features/suppliers/shared/types';
import type { SupplierSelectItem } from '../../list/actions.server';
import type { NewSupplierData } from '../reading.types';
import { createSupplierFromReading } from '../supplier-actions.server';
import { newSupplierSchema, type NewSupplierInput } from '../supplier.validators';
import { _OptionSelect } from '@/modules/commercial/shared/components/document-reading/_OptionSelect';
import {
  _QuickCreateDialog,
  type QuickCreateTexts,
} from '@/modules/commercial/shared/components/document-reading/_QuickCreateDialog';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';

const TAX_CONDITIONS = Object.entries(SUPPLIER_TAX_CONDITION_LABELS);

const TEXTS: QuickCreateTexts = {
  action: 'Crear proveedor',
  created: 'Proveedor creado',
  failed: 'No se pudo crear el proveedor. Probá de nuevo.',
};

interface CreateSupplierFromReadingProps {
  supplier: NewSupplierData;
  onCreated: (supplier: SupplierSelectItem) => void;
}

/** Alta rápida del proveedor con los datos leídos, para confirmar o corregir. */
export function _CreateSupplierFromReading({
  supplier,
  onCreated,
}: CreateSupplierFromReadingProps) {
  const defaultValues: DefaultValues<NewSupplierInput> = {
    businessName: supplier.businessName,
    taxId: supplier.taxId,
    taxCondition: supplier.taxCondition ?? undefined,
  };
  const form = useForm<NewSupplierInput>({
    resolver: zodResolver(newSupplierSchema),
    defaultValues,
  });

  return (
    <_QuickCreateDialog
      form={form}
      texts={TEXTS}
      create={createSupplierFromReading}
      onCreated={onCreated}
    >
      <FormField
        control={form.control}
        name="businessName"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Razón social *</FormLabel>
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
            <FormLabel>CUIT *</FormLabel>
            <FormControl>
              <Input {...field} className="font-mono" />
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
            <_ReviewHint show={!supplier.taxCondition && !field.value} />
            <FormMessage />
          </FormItem>
        )}
      />
    </_QuickCreateDialog>
  );
}
