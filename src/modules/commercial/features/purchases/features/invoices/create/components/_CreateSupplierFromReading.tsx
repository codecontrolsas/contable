'use client';

import { useState } from 'react';
import { useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog';
import {
  Form,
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
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';

const TAX_CONDITIONS = Object.entries(SUPPLIER_TAX_CONDITION_LABELS);

interface CreateSupplierFromReadingProps {
  supplier: NewSupplierData;
  onCreated: (supplier: SupplierSelectItem) => void;
}

/** Alta rápida del proveedor con los datos leídos, para confirmar o corregir. */
export function _CreateSupplierFromReading({
  supplier,
  onCreated,
}: CreateSupplierFromReadingProps) {
  const [isOpen, setIsOpen] = useState(false);
  const defaultValues: DefaultValues<NewSupplierInput> = {
    businessName: supplier.businessName,
    taxId: supplier.taxId,
    taxCondition: supplier.taxCondition ?? undefined,
  };
  const form = useForm<NewSupplierInput>({
    resolver: zodResolver(newSupplierSchema),
    defaultValues,
  });

  const mutation = useMutation({
    mutationFn: createSupplierFromReading,
    onSuccess: (result) => {
      if (!result.ok) return;
      toast.success('Proveedor creado');
      setIsOpen(false);
      onCreated(result.data);
    },
  });
  const error = mutation.isError
    ? 'No se pudo crear el proveedor. Probá de nuevo.'
    : mutation.data && !mutation.data.ok && mutation.data.error;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="mt-2">
          Crear proveedor
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crear proveedor</DialogTitle>
          <DialogDescription>
            Son los datos leídos de la factura. Revisalos antes de crearlo.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            noValidate
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => mutation.mutate(data))}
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
                  <_OptionSelect
                    value={field.value ?? ''}
                    options={TAX_CONDITIONS}
                    onChange={field.onChange}
                  />
                  <_ReviewHint show={!supplier.taxCondition && !field.value} />
                  <FormMessage />
                </FormItem>
              )}
            />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? 'Creando...' : 'Crear proveedor'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
