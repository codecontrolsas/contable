'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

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
import { getLeadDetail } from '@/modules/commercial/features/leads/detail/actions.server';
import { _ConvertLeadModal } from '@/modules/commercial/features/leads/list/components/_ConvertLeadModal';
import { OPPORTUNITY_BOARD_QUERY_KEY, OPPORTUNITY_DETAIL_QUERY_KEY } from '../query-keys';

interface Props {
  conversion: { leadId: string; name: string };
  onClose: () => void;
}

/** Al ganar una oportunidad de un lead sin convertir: ofrece convertirlo (rechazarlo no deshace la ganada). */
export function _WonConversionDialog({ conversion, onClose }: Props) {
  const queryClient = useQueryClient();
  const [converting, setConverting] = useState(false);
  const { data: lead, isError, isSuccess } = useQuery({
    queryKey: ['lead-convert-source', conversion.leadId],
    queryFn: () => getLeadDetail(conversion.leadId),
    enabled: converting,
  });
  const failed = converting && (isError || (isSuccess && !lead));
  useEffect(() => {
    if (!failed) return;
    toast.error('No se pudo abrir la conversión');
    onClose();
  }, [failed, onClose]);

  if (converting) {
    if (!lead) return null;
    return (
      <_ConvertLeadModal
        open
        lead={lead}
        onOpenChange={(open) => !open && onClose()}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: OPPORTUNITY_BOARD_QUERY_KEY });
          void queryClient.invalidateQueries({ queryKey: OPPORTUNITY_DETAIL_QUERY_KEY });
        }}
      />
    );
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¡Oportunidad ganada!</AlertDialogTitle>
          <AlertDialogDescription>
            {conversion.name} todavía es un lead. ¿Querés convertirlo en cliente ahora?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Ahora no</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              setConverting(true);
            }}
          >
            Convertir a cliente
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
