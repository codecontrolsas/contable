'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { GitBranchPlus } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Textarea } from '@/shared/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { createQuoteVersion } from '../actions.server';

const quantity = z.string().regex(/^(\d+(\.\d{1,3})?)?$/, 'Cantidad inválida');
const price = z.string().regex(/^(\d+(\.\d{1,2})?)?$/, 'Precio inválido (hasta 2 decimales)');

const versionFormSchema = z.object({
  lines: z.array(z.object({ lineId: z.string(), addQuantity: quantity, newUnitPrice: price })),
  reason: z.string().max(500).optional(),
});
type VersionFormInput = z.infer<typeof versionFormSchema>;

export type VersionDialogLine = {
  id: string;
  description: string;
  billingMode: 'FIXED' | 'CONSUMPTION';
  quantity: number;
  invoicedQty: number;
  unitPrice: number;
};

interface Props {
  quoteId: string;
  currency: string;
  lines: VersionDialogLine[];
}

const fmt = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });

/** Nueva versión de un presupuesto aceptado: agregar cantidad y cambiar precios */
export function _QuoteVersionDialog({ quoteId, currency, lines }: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const form = useForm<VersionFormInput>({
    resolver: zodResolver(versionFormSchema),
    defaultValues: {
      lines: lines.map((l) => ({ lineId: l.id, addQuantity: '', newUnitPrice: '' })),
      reason: '',
    },
  });

  const onSubmit = async (data: VersionFormInput) => {
    try {
      const result = await createQuoteVersion(quoteId, {
        changes: data.lines.map((l) => ({
          lineId: l.lineId,
          addQuantity: l.addQuantity ? parseFloat(l.addQuantity) : 0,
          newUnitPrice: l.newUnitPrice ? parseFloat(l.newUnitPrice) : null,
        })),
        reason: data.reason,
      });
      toast.success(`Versión ${result.version} creada`);
      setOpen(false);
      form.reset();
      queryClient.invalidateQueries({ queryKey: ['quote-versions', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la versión');
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="quote-new-version">
        <GitBranchPlus className="mr-2 h-4 w-4" />
        Nueva versión
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nueva versión</DialogTitle>
            <DialogDescription>
              La nueva versión queda aceptada y el precio nuevo rige para lo que se facture desde ahora. La
              versión actual se guarda en el historial.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="max-h-[50vh] overflow-y-auto divide-y rounded-md border">
              {lines.map((line, index) => (
                <div key={line.id} className="grid gap-2 p-3 sm:grid-cols-[1fr_120px_140px] sm:items-center">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{line.description}</div>
                    <div className="text-xs text-muted-foreground">
                      {line.billingMode === 'CONSUMPTION'
                        ? `A consumo · facturado ${fmt(line.invoicedQty)}`
                        : `Facturado ${fmt(line.invoicedQty)} de ${fmt(line.quantity)}`}
                    </div>
                  </div>
                  {line.billingMode === 'FIXED' ? (
                    <Input
                      {...form.register(`lines.${index}.addQuantity`)}
                      inputMode="decimal"
                      placeholder="Agregar cantidad"
                      aria-label={`Agregar cantidad a ${line.description}`}
                      data-testid={`quote-version-add-qty-${index}`}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">Sin cantidad</span>
                  )}
                  <Input
                    {...form.register(`lines.${index}.newUnitPrice`)}
                    inputMode="decimal"
                    placeholder={`Precio nuevo (${currency} ${fmt(line.unitPrice)})`}
                    aria-label={`Precio nuevo de ${line.description}`}
                    data-testid={`quote-version-price-${index}`}
                  />
                </div>
              ))}
            </div>
            <Textarea {...form.register('reason')} placeholder="Motivo (opcional), ej. Renovación 2027" rows={2} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Guardando...' : 'Crear versión'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
