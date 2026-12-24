'use client';

import moment from 'moment';
import Link from 'next/link';
import { Pencil, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import type { CrmOpportunityStage } from '@/generated/prisma/enums';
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
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { formatCurrency } from '@/shared/utils/formatters';
import { lossReasonLabels, opportunityStageLabels } from '@/shared/utils/mappers';
import { deleteOpportunity } from '../actions.server';
import { _OpportunityFormDialog } from '../board/components/_OpportunityFormDialog';
import { SEQUENCES_QUERY_KEY } from '@/modules/commercial/features/sequences/query-keys';
import { OPPORTUNITY_BOARD_QUERY_KEY, OPPORTUNITY_DETAIL_QUERY_KEY } from '../board/query-keys';
import type { OpportunityDetail } from '../types';

const BASE = '/dashboard/company/commercial';
const STAGES = Object.keys(opportunityStageLabels) as CrmOpportunityStage[];

interface Props {
  detail: OpportunityDetail;
  /** Etapa que se muestra (la optimista mientras el servidor confirma). */
  stage: CrmOpportunityStage;
  canUpdate: boolean;
  canDelete: boolean;
  onStageChange: (stage: CrmOpportunityStage) => void;
  onDeleted: () => void;
}

export function _OpportunityHeader({ detail, stage, canUpdate, canDelete, onStageChange, onDeleted }: Props) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { target } = detail;
  // Si el lead y el cliente se eliminaron la oportunidad queda sin empresa: sin enlace
  const href = !target.id ? null : target.kind === 'lead' ? `${BASE}/leads/${target.id}` : `${BASE}/clients/${target.id}?tab=followup`;

  const confirmDelete = async () => {
    try {
      const result = await deleteOpportunity(detail.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Oportunidad eliminada');
      onDeleted();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_BOARD_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: OPPORTUNITY_DETAIL_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: SEQUENCES_QUERY_KEY }),
      ]);
    } catch {
      toast.error('No se pudo eliminar la oportunidad');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        {href ? (
          <Link href={href} className="truncate font-medium hover:underline">
            {target.name}
          </Link>
        ) : (
          <span className="truncate text-muted-foreground">Sin empresa</span>
        )}
        {href && (
          <Badge variant="outline" className="shrink-0">
            {target.kind === 'lead' ? 'Lead' : 'Cliente'}
          </Badge>
        )}
        {detail.isRenewal && (
          <Badge variant="secondary" className="shrink-0" data-testid="renewal-badge">
            Renovación
          </Badge>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Select value={stage} onValueChange={(v) => onStageChange(v as CrmOpportunityStage)} disabled={!canUpdate}>
          <SelectTrigger aria-label="Etapa">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STAGES.map((s) => (
              <SelectItem key={s} value={s}>
                {opportunityStageLabels[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <dl className="text-sm">
          <dt className="sr-only">Monto</dt>
          <dd className="font-medium">
            {detail.amount ? formatCurrency(detail.amount.amount, detail.amount.currency) : 'Sin monto'}
          </dd>
          <dt className="sr-only">Fecha estimada de cierre</dt>
          <dd className="text-xs text-muted-foreground">
            {detail.expectedCloseDate
              ? `Cierre estimado ${moment(detail.expectedCloseDate, 'YYYY-MM-DD').format('DD/MM/YYYY')}`
              : 'Sin fecha de cierre'}
          </dd>
        </dl>
      </div>

      {stage === 'LOST' && detail.lossReason && (
        <p className="text-sm text-muted-foreground">
          Motivo: {lossReasonLabels[detail.lossReason]}
          {detail.lossNote && ` — ${detail.lossNote}`}
        </p>
      )}

      {(canUpdate || canDelete) && (
        <div className="flex flex-wrap gap-2">
          {canUpdate && (
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="mr-1 h-4 w-4" />
              Editar
            </Button>
          )}
          {canDelete && (
            <Button type="button" size="sm" variant="outline" onClick={() => setDeleting(true)}>
              <Trash2 className="mr-1 h-4 w-4" />
              Eliminar
            </Button>
          )}
        </div>
      )}

      {editing && (
        <_OpportunityFormDialog
          opportunity={{
            id: detail.id,
            name: detail.name,
            amount: detail.amountManual,
            currency: detail.currency,
            expectedCloseDate: detail.expectedCloseDate,
          }}
          onClose={() => setEditing(false)}
        />
      )}
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la oportunidad?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{detail.name}&quot; se va a borrar. Sus actividades, compromisos, correos y presupuestos quedan en la empresa sin oportunidad.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
