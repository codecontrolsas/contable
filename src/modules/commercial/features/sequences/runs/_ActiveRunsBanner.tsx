'use client';

import { useQuery } from '@tanstack/react-query';
import { ListChecks } from 'lucide-react';
import { useState } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { useFollowupAction } from '@/modules/commercial/features/followup/components/useFollowupAction';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { stopSequence } from '../actions.server';
import { activeRunsQueryKey } from '../query-keys';
import { getActiveRuns } from '../queries.server';
import type { ActiveRun } from '../types';

interface Props {
  target: FollowupTarget;
  /** Desde el panel de una oportunidad: solo las secuencias de esa oportunidad */
  opportunityId?: string;
}

/** Aviso "Secuencia <nombre> · paso <n> de <total>" con el botón Detener, por cada secuencia en curso. */
export function _ActiveRunsBanner({ target, opportunityId }: Props) {
  const run = useFollowupAction();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission('commercial.followup', 'update');
  const [stopping, setStopping] = useState<ActiveRun | null>(null);
  const { data: runs = [] } = useQuery({
    queryKey: activeRunsQueryKey(target.kind, target.id, opportunityId ?? null),
    queryFn: () => getActiveRuns({ ...target, opportunityId }),
    enabled: hasPermission('commercial.followup', 'view'),
    staleTime: 30_000,
  });
  if (runs.length === 0) return null;

  return (
    <div className="space-y-2">
      {runs.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="active-sequence">
          <span className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 shrink-0 text-muted-foreground" />
            Secuencia {r.sequenceName} · paso {r.step} de {r.total}
          </span>
          {canUpdate && (
            <Button size="sm" variant="outline" onClick={() => setStopping(r)}>
              Detener
            </Button>
          )}
        </div>
      ))}
      <AlertDialog open={!!stopping} onOpenChange={(open) => !open && setStopping(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Detener la secuencia?</AlertDialogTitle>
            <AlertDialogDescription>
              Se detiene &quot;{stopping?.sequenceName}&quot; y el compromiso pendiente de su paso actual se cancela.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const current = stopping;
                setStopping(null);
                if (current) void run(() => stopSequence(current.id), 'Secuencia detenida');
              }}
            >
              Detener secuencia
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
