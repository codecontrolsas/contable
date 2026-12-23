'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';

import { unwrapActionResult } from '@/shared/utils/action-result';

import { importArcaKeyPair, type ArcaEnvironment } from '../actions.server';
import { ARCA_ENVIRONMENT_LABELS } from '../constants';

interface Props {
  /** Sin un CUIT válido en la empresa el servidor rechaza la importación: el botón queda apagado */
  cuitValid: boolean;
}

/** Alternativa para quien ya tiene el certificado y la clave privada (generados fuera del sistema). */
export function ArcaImportKeyPair({ cuitValid }: Props) {
  const router = useRouter();
  const [environment, setEnvironment] = useState<ArcaEnvironment>('HOMOLOGACION');
  const [certificatePem, setCertificatePem] = useState('');
  const [privateKeyPem, setPrivateKeyPem] = useState('');

  const mutation = useMutation({
    mutationFn: async () =>
      unwrapActionResult(await importArcaKeyPair({ environment, certificatePem, privateKeyPem })),
    onSuccess: () => {
      toast.success('Certificado y clave importados correctamente');
      setCertificatePem('');
      setPrivateKeyPem('');
      router.refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Ambiente</Label>
        <Select value={environment} onValueChange={(v) => setEnvironment(v as ArcaEnvironment)}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(ARCA_ENVIRONMENT_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="import-cert">Certificado (.crt)</Label>
        <Textarea
          id="import-cert"
          value={certificatePem}
          onChange={(e) => setCertificatePem(e.target.value)}
          placeholder="-----BEGIN CERTIFICATE-----"
          className="min-h-28 font-mono text-xs"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="import-key">Clave privada (.key)</Label>
        <Textarea
          id="import-key"
          value={privateKeyPem}
          onChange={(e) => setPrivateKeyPem(e.target.value)}
          placeholder="-----BEGIN PRIVATE KEY-----"
          className="min-h-28 font-mono text-xs"
        />
      </div>
      <Button
        onClick={() => mutation.mutate()}
        disabled={!cuitValid || !certificatePem.trim() || !privateKeyPem.trim() || mutation.isPending}
        className="w-full sm:w-auto"
      >
        {mutation.isPending ? 'Importando...' : 'Importar certificado y clave'}
      </Button>
    </div>
  );
}
