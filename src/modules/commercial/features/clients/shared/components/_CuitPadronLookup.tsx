'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';

import { canLookupClientCuit, lookupClientCuit } from '../padron.server';
import {
  buildPadronPatch,
  type ClientFormCurrent,
  type PadronPatch,
} from '../padron-fill';

const FIELD_LABELS: Record<keyof PadronPatch, string> = {
  name: 'razón social',
  address: 'domicilio',
  taxCondition: 'condición de IVA',
};

interface Props {
  /** CUIT tal cual está escrito en el formulario */
  cuit: string;
  /** Valores actuales del formulario (para no pisar lo que ya se escribió) */
  getCurrent: () => ClientFormCurrent;
  /** Aplica los campos a completar en el formulario */
  onFill: (patch: PadronPatch) => void;
  enabled: boolean;
}

/** Botón "Consultar en ARCA": completa razón social, condición de IVA y domicilio desde el padrón. */
export function _CuitPadronLookup({ cuit, getCurrent, onFill, enabled }: Props) {
  const { data: canLookup = false } = useQuery({
    queryKey: ['clients', 'padron-available'],
    queryFn: canLookupClientCuit,
    enabled,
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: lookupClientCuit,
    onSuccess: (result) => {
      if (!result.found || !result.data) {
        toast.error(result.errorMessage ?? 'No se encontró información para ese CUIT');
        return;
      }
      const patch = buildPadronPatch(getCurrent(), result.data);
      const filled = (Object.keys(patch) as (keyof PadronPatch)[]).map((k) => FIELD_LABELS[k]);
      onFill(patch);
      toast.success(
        filled.length > 0
          ? `Datos de ARCA cargados: ${filled.join(', ')}`
          : 'ARCA encontró el CUIT, pero los campos ya estaban completos'
      );
    },
    onError: () => toast.error('No se pudo consultar el padrón de ARCA. Intentá de nuevo.'),
  });

  if (!canLookup) return null;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shrink-0"
      disabled={mutation.isPending || cuit.replace(/\D/g, '').length !== 11}
      onClick={() => mutation.mutate(cuit)}
    >
      <Search className="mr-1.5 h-4 w-4" />
      {mutation.isPending ? 'Consultando...' : 'Consultar en ARCA'}
    </Button>
  );
}
