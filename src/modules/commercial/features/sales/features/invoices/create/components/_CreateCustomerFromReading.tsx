'use client';

import { useState } from 'react';
import { useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { z } from 'zod';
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
import { customerTaxConditionLabels } from '@/shared/utils/mappers';
import { _OptionSelect } from '@/modules/commercial/shared/components/document-reading/_OptionSelect';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import type { NewCustomerData } from '../../shared/sale-from-reading';
import type { CustomerSelectItem } from '../../shared/types';
import { newCustomerSchema } from '../../shared/validators';
import { createCustomerFromReading } from '../customer-actions.server';

type NewCustomerInput = z.infer<typeof newCustomerSchema>;

const TAX_CONDITIONS = Object.entries(customerTaxConditionLabels);

interface CreateCustomerFromReadingProps {
  customer: NewCustomerData;
  onCreated: (customer: CustomerSelectItem) => void;
}

/** Alta rápida del cliente con los datos leídos, para confirmar o corregir. */
export function _CreateCustomerFromReading({ customer, onCreated }: CreateCustomerFromReadingProps) {
  const [isOpen, setIsOpen] = useState(false);
  const defaultValues: DefaultValues<NewCustomerInput> = {
    name: customer.name,
    taxId: customer.taxId,
    taxCondition: customer.taxCondition ?? undefined,
  };
  const form = useForm<NewCustomerInput>({
    resolver: zodResolver(newCustomerSchema),
    defaultValues,
  });

  const mutation = useMutation({
    mutationFn: createCustomerFromReading,
    onSuccess: (result) => {
      if (!result.ok) return;
      toast.success('Cliente creado');
      setIsOpen(false);
      onCreated(result.data);
    },
  });
  const error = mutation.isError
    ? 'No se pudo crear el cliente. Probá de nuevo.'
    : mutation.data && !mutation.data.ok && mutation.data.error;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="mt-2">
          Crear cliente
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crear cliente</DialogTitle>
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
                  <_OptionSelect
                    value={field.value ?? ''}
                    options={TAX_CONDITIONS}
                    onChange={field.onChange}
                  />
                  <_ReviewHint show={!customer.taxCondition && !field.value} />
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
                {mutation.isPending ? 'Creando...' : 'Crear cliente'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
