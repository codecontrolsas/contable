'use client';

import { CircleAlert } from 'lucide-react';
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
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import type { OfferedAlternative } from '@/modules/commercial/shared/document-reading/types';

interface ReadingErrorProps {
  message: string;
  alternative: OfferedAlternative | null;
  /** Vuelve a leer con el proveedor configurado. */
  onRetry: () => void;
  /** Lee con la alternativa: solo desde el botón que confirma la autorización. */
  onAuthorize: (alternative: OfferedAlternative) => void;
  onManual: () => void;
  onOtherFile: () => void;
}

export function _ReadingError({
  message,
  alternative,
  onRetry,
  onAuthorize,
  onManual,
  onOtherFile,
}: ReadingErrorProps) {
  return (
    <Card className="gap-4 p-6" role="alert">
      <div className="flex items-start gap-3">
        <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div className="space-y-1">
          <h3 className="font-semibold">No pudimos leer la factura</h3>
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {alternative && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button">Leer con {alternative.label}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Leer con {alternative.label}</AlertDialogTitle>
                <AlertDialogDescription>
                  ¿Autorizás a leer este archivo con {alternative.label}? Se envía a Anthropic y
                  tiene un costo adicional.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => onAuthorize(alternative)}>
                  Autorizar y leer
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <Button type="button" variant="outline" onClick={onRetry}>
          Reintentar
        </Button>
        <Button type="button" variant="outline" onClick={onManual}>
          Cargar a mano
        </Button>
        <Button type="button" variant="ghost" onClick={onOtherFile}>
          Elegir otro archivo
        </Button>
      </div>
    </Card>
  );
}
