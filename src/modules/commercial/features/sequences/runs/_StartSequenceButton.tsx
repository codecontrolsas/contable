'use client';

import { useQuery } from '@tanstack/react-query';
import { ListChecks } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { useFollowupAction } from '@/modules/commercial/features/followup/components/useFollowupAction';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { startSequence } from '../actions.server';
import { STARTABLE_SEQUENCES_QUERY_KEY } from '../query-keys';
import { getStartableSequences } from '../queries.server';

interface Props {
  target: FollowupTarget;
  /** Desde el panel de una oportunidad: la secuencia queda vinculada a ella */
  opportunityId?: string;
}

/** "Iniciar secuencia": elige entre las secuencias activas que se arrancan a mano. No se muestra si no hay ninguna. */
export function _StartSequenceButton({ target, opportunityId }: Props) {
  const run = useFollowupAction();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission('commercial.followup', 'create');
  const { data: sequences = [] } = useQuery({
    queryKey: STARTABLE_SEQUENCES_QUERY_KEY,
    queryFn: getStartableSequences,
    enabled: canCreate,
    staleTime: 60_000,
  });
  if (!canCreate || sequences.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline">
          <ListChecks className="mr-1 h-4 w-4" />
          Iniciar secuencia
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {sequences.map((s) => (
          <DropdownMenuItem
            key={s.id}
            onClick={() => run(() => startSequence({ ...target, opportunityId }, s.id), 'Secuencia iniciada')}
          >
            {s.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
