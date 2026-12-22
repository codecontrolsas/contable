'use client';

import { useState, type ReactNode } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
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
import { Form } from '@/shared/components/ui/form';
import type { ActionResult } from '@/shared/utils/action-result';

export interface QuickCreateTexts {
  /** Botón que abre el diálogo, título y botón que confirma: "Crear proveedor". */
  action: string;
  /** Aviso al crearlo: "Proveedor creado". */
  created: string;
  /** Error inesperado: "No se pudo crear el proveedor. Probá de nuevo." */
  failed: string;
}

interface QuickCreateDialogProps<TInput extends FieldValues, TItem> {
  form: UseFormReturn<TInput>;
  texts: QuickCreateTexts;
  create: (data: TInput) => Promise<ActionResult<TItem>>;
  onCreated: (item: TItem) => void;
  /** Los campos del alta, con el `control` de `form`. */
  children: ReactNode;
}

/**
 * Alta rápida (proveedor o cliente) con los datos leídos de una factura, para confirmar o corregir.
 * Cada vez que se abre arranca de nuevo con los datos leídos.
 */
export function _QuickCreateDialog<TInput extends FieldValues, TItem>({
  form,
  texts,
  create,
  onCreated,
  children,
}: QuickCreateDialogProps<TInput, TItem>) {
  const [isOpen, setIsOpen] = useState(false);

  const mutation = useMutation({
    mutationFn: create,
    onSuccess: (result) => {
      if (!result.ok) return;
      toast.success(texts.created);
      setIsOpen(false);
      onCreated(result.data);
    },
  });
  const error = mutation.isError
    ? texts.failed
    : mutation.data && !mutation.data.ok && mutation.data.error;

  const changeOpen = (open: boolean) => {
    if (open) {
      form.reset();
      mutation.reset();
    }
    setIsOpen(open);
  };

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="mt-2">
          {texts.action}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{texts.action}</DialogTitle>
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
            {children}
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
                {mutation.isPending ? 'Creando...' : texts.action}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
