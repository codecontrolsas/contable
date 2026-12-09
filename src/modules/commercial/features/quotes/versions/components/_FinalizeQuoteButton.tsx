'use client';

import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Flag } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/components/ui/alert-dialog';
import { finalizeQuote } from '../actions.server';

/** Cierra un presupuesto aceptado aunque queden ítems pendientes */
export function _FinalizeQuoteButton({ quoteId }: { quoteId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => finalizeQuote(quoteId),
    onSuccess: () => {
      toast.success('Presupuesto finalizado');
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      router.refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo finalizar'),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={mutation.isPending} data-testid="quote-finalize">
          <Flag className="mr-2 h-4 w-4" />
          Finalizar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Finalizar el presupuesto?</AlertDialogTitle>
          <AlertDialogDescription>
            El presupuesto se cierra aunque queden ítems pendientes; las líneas a consumo dejan de ofrecerse al
            facturar. Para reabrirlo, creá una nueva versión que agregue cantidad o cambie algún precio.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate()}>Finalizar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
