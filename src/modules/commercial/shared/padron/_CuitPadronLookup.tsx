'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';

import type { PadronPatch } from './padron-fill';

const FIELD_LABELS: Record<keyof PadronPatch, string> = {
  name: 'razón social',
  address: 'domicilio',
  taxCondition: 'condición de IVA',
};

interface LookupResult<TData> {
  found: boolean;
  data?: TData;
  errorMessage?: string;
}

interface Props<TData> {
  /** CUIT tal cual está escrito en el formulario */
  cuit: string;
  enabled: boolean;
  /** Clave de React Query de la disponibilidad (distinta por formulario: cada uno tiene su permiso) */
  availabilityKey: readonly string[];
  /** ¿Se puede consultar? (permiso + credencial ARCA activa). Si no, el botón no se muestra. */
  canLookup: () => Promise<boolean>;
  /** Consulta el padrón. Nunca tira: devuelve errorMessage. */
  lookup: (cuit: string) => Promise<LookupResult<TData>>;
  /** Qué completar con los datos del padrón, sin pisar lo que el usuario ya escribió */
  buildPatch: (data: TData) => PadronPatch;
  /** Aplica los campos a completar en el formulario */
  onFill: (patch: PadronPatch) => void;
}

/** Botón "Consultar en ARCA": completa los datos del formulario desde el padrón. */
export function _CuitPadronLookup<TData>({
  cuit,
  enabled,
  availabilityKey,
  canLookup,
  lookup,
  buildPatch,
  onFill,
}: Props<TData>) {
  const { data: available = false } = useQuery({
    queryKey: availabilityKey,
    queryFn: canLookup,
    enabled,
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: lookup,
    onSuccess: (result) => {
      if (!result.found || !result.data) {
        toast.error(result.errorMessage ?? 'No se encontró información para ese CUIT');
        return;
      }
      const patch = buildPatch(result.data);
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

  if (!available) return null;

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
