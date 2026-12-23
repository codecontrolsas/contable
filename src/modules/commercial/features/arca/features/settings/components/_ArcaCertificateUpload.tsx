'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';

import { unwrapActionResult } from '@/shared/utils/action-result';

import { uploadArcaCertificate } from '../actions.server';
import { ARCA_PEM_MAX_CHARS } from '../constants';

interface Props {
  credentialId: string;
  onDone?: () => void;
}

/** Pegar o subir el .crt que devuelve ARCA para la solicitud generada. */
export function ArcaCertificateUpload({ credentialId, onDone }: Props) {
  const router = useRouter();
  const [pem, setPem] = useState('');

  const mutation = useMutation({
    mutationFn: async () =>
      unwrapActionResult(await uploadArcaCertificate({ credentialId, certificatePem: pem })),
    onSuccess: () => {
      toast.success('Certificado cargado correctamente');
      setPem('');
      router.refresh();
      onDone?.();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    // Un .crt pesa unos pocos KB: no leer archivos equivocados (el servidor también lo valida)
    if (file.size > ARCA_PEM_MAX_CHARS) {
      toast.error('El archivo es demasiado grande para ser un certificado');
      return;
    }
    setPem(await file.text());
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor={`crt-file-${credentialId}`}>Archivo del certificado (.crt)</Label>
        <Input
          id={`crt-file-${credentialId}`}
          type="file"
          accept=".crt,.pem,.cer"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`crt-text-${credentialId}`}>O pegá su contenido</Label>
        <Textarea
          id={`crt-text-${credentialId}`}
          value={pem}
          onChange={(e) => setPem(e.target.value)}
          placeholder="-----BEGIN CERTIFICATE-----"
          className="min-h-32 font-mono text-xs"
        />
      </div>
      <Button
        onClick={() => mutation.mutate()}
        disabled={!pem.trim() || mutation.isPending}
        className="w-full sm:w-auto"
      >
        {mutation.isPending ? 'Verificando...' : 'Guardar certificado'}
      </Button>
    </div>
  );
}
