'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';

export interface ArcaFailureInfo {
  error: string;
  arca?: { observations: string[]; errors: string[] };
}

interface Props {
  failure: ArcaFailureInfo | null;
  onClose: () => void;
}

function MessageList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {items.map((item, index) => (
          <li key={`${index}-${item}`}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Muestra lo que informó ARCA (o por qué no se pudo autorizar): no desaparece solo como un toast. */
export function _ArcaFailureDialog({ failure, onClose }: Props) {
  const rejected = Boolean(failure?.arca && (failure.arca.errors.length > 0 || failure.arca.observations.length > 0));

  return (
    <AlertDialog open={failure !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent data-testid="arca-failure-dialog" className="max-h-[90vh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{rejected ? 'ARCA rechazó el comprobante' : 'No se pudo autorizar en ARCA'}</AlertDialogTitle>
          <AlertDialogDescription className="break-words">{failure?.error}</AlertDialogDescription>
        </AlertDialogHeader>
        {failure?.arca && (
          <div className="space-y-3">
            <MessageList title="Errores" items={failure.arca.errors} />
            <MessageList title="Observaciones" items={failure.arca.observations} />
          </div>
        )}
        <p className="text-sm text-muted-foreground">No se confirmó nada: podés corregirlo y volver a intentar.</p>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>Entendido</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
