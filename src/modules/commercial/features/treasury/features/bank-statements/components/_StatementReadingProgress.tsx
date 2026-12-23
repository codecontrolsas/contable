'use client';

import { CircleAlert, Loader2 } from 'lucide-react';

import type { OfferedAlternative } from '@/modules/commercial/shared/document-reading/types';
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
import { Progress } from '@/shared/components/ui/progress';

import { keptPagesText } from '../lib/labels';
import type { ReadingState } from '../reading-state';

interface Props {
  state: Extract<ReadingState, { status: 'reading' | 'failed' }>;
  providerLabel: string;
  onRetry: () => void;
  onAuthorize: (alternative: OfferedAlternative) => void;
  onCancel: () => void;
}

/** Avance de la lectura hoja por hoja, y el error de la hoja que falló con sus salidas. */
export function _StatementReadingProgress({ state, providerLabel, onRetry, onAuthorize, onCancel }: Props) {
  const { page, total, pages } = state;
  const reader = state.alternative?.label ?? providerLabel;

  if (state.status === 'reading') {
    return (
      <Card className="items-center gap-4 p-8 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <div role="status" className="space-y-1">
          <p className="font-medium">
            Leyendo hoja {page} de {total}
          </p>
          <p className="text-sm text-muted-foreground">
            Con {reader}. Después vas a poder revisar todo antes de aplicar.
          </p>
        </div>
        <Progress value={(pages.length / total) * 100} className="max-w-sm" />
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      </Card>
    );
  }

  const { offered } = state;
  return (
    <Card className="gap-4 p-6" role="alert">
      <div className="flex items-start gap-3">
        <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div className="space-y-1">
          <h3 className="font-semibold">
            No pudimos leer la hoja {page} de {total}
          </h3>
          <p className="text-sm text-muted-foreground">{state.error}</p>
          {pages.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {keptPagesText(pages.length)}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {offered && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button">Leer con {offered.label}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Leer con {offered.label}</AlertDialogTitle>
                <AlertDialogDescription>
                  ¿Autorizás a leer las hojas que faltan con {offered.label}? El archivo se envía a otro servicio y
                  puede tener un costo adicional. Vale solo para este resumen.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => onAuthorize(offered)}>Autorizar y leer</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <Button type="button" variant="outline" onClick={onRetry}>
          Reintentar hoja {page}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Elegir otro archivo
        </Button>
      </div>
    </Card>
  );
}
