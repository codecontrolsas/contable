'use client';

import { AlertTriangle, ArrowRight, Ban, Edit, RotateCcw } from 'lucide-react';
import moment from 'moment';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { BackButton } from '@/shared/components/common/BackButton';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { needsNextStep, todayKey } from '@/shared/lib/followup';
import { cn } from '@/shared/lib/utils';
import { leadStatusLabels, lossReasonLabels } from '@/shared/utils/mappers';
import type { LeadStatus } from '@/generated/prisma/enums';
import { _ConvertLeadModal } from '../../list/components/_ConvertLeadModal';
import { _LeadFormModal } from '../../list/components/_LeadFormModal';
import { updateLeadStatus } from '../../list/actions.server';
import { _DiscardLeadDialog } from '../../shared/components/_DiscardLeadDialog';
import { useRecoverLead } from '../../shared/useRecoverLead';
import { _LeadDetails } from './_LeadDetails';
import type { LeadDetailData } from '../actions.server';

interface Props {
  lead: LeadDetailData;
}

// CONVERTED se alcanza solo con "Convertir a cliente" y REJECTED solo con "Descartar" (pide motivo)
const SELECTABLE_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'INACTIVE'];

export function _LeadHeader({ lead }: Props) {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const [editOpen, setEditOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const recover = useRecoverLead(() => router.refresh());

  const discarded = lead.status === 'REJECTED';
  const canUpdate = hasPermission('commercial.leads', 'update');
  const canConvert = hasPermission('commercial.leads', 'approve') && !discarded;
  const overdue = !!lead.nextStep && lead.nextStep.dueDate < todayKey();

  const handleStatus = async (status: LeadStatus) => {
    try {
      await updateLeadStatus(lead.id, status);
      toast.success('Estado actualizado');
      router.refresh();
    } catch {
      toast.error('Error al actualizar el estado');
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex items-start gap-3 sm:gap-4">
        <BackButton variant="outline" />
        <div className="space-y-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{lead.name}</h1>
            {lead.taxId && <p className="text-sm text-muted-foreground">CUIT: {lead.taxId}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canUpdate && !discarded ? (
              <Select value={lead.status} onValueChange={(v) => handleStatus(v as LeadStatus)}>
                <SelectTrigger className="h-8 w-44" aria-label="Estado del lead">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SELECTABLE_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {leadStatusLabels[status]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Badge variant={discarded ? 'destructive' : 'secondary'}>{leadStatusLabels[lead.status]}</Badge>
            )}
            {lead.nextStep ? (
              <span className={cn('text-sm', overdue && 'font-medium text-destructive')}>
                Próximo paso: {lead.nextStep.description} · {moment.utc(lead.nextStep.dueDate).format('DD/MM/YYYY')}
              </span>
            ) : (
              needsNextStep(lead.status, lead.nextStep) && (
                <Badge variant="warning" className="gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  Sin próximo paso
                </Badge>
              )
            )}
          </div>
          {discarded && (
            <p className="max-w-prose text-sm text-muted-foreground">
              Motivo: {lead.discardReason ? lossReasonLabels[lead.discardReason] : 'sin registrar'}
              {lead.discardNote && ` — ${lead.discardNote}`}
              {lead.discardedAt && ` · ${moment(lead.discardedAt).format('DD/MM/YYYY')}`}
            </p>
          )}
          <_LeadDetails lead={lead} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {canUpdate && (
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <Edit className="mr-2 h-4 w-4" />
            Editar
          </Button>
        )}
        {canUpdate && !discarded && lead.status !== 'CONVERTED' && (
          <Button variant="outline" onClick={() => setDiscardOpen(true)}>
            <Ban className="mr-2 h-4 w-4" />
            Descartar
          </Button>
        )}
        {canUpdate && discarded && (
          <Button disabled={recover.isPending} onClick={() => recover.mutate(lead.id)}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Recuperar
          </Button>
        )}
        {canConvert && (
          <Button onClick={() => setConvertOpen(true)}>
            <ArrowRight className="mr-2 h-4 w-4" />
            Convertir a cliente
          </Button>
        )}
      </div>

      <_LeadFormModal open={editOpen} onOpenChange={setEditOpen} lead={lead} onSuccess={() => router.refresh()} />
      {discardOpen && (
        <_DiscardLeadDialog lead={lead} onClose={() => setDiscardOpen(false)} onSuccess={() => router.refresh()} />
      )}
      <_ConvertLeadModal
        open={convertOpen}
        onOpenChange={setConvertOpen}
        lead={lead}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
