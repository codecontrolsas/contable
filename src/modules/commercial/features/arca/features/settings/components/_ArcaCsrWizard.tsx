'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Download } from 'lucide-react';
import { toast } from 'sonner';

import { usePermissions } from '@/shared/hooks/usePermissions';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/components/ui/collapsible';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';

import { unwrapActionResult } from '@/shared/utils/action-result';

import { generateArcaCsr, type ArcaCredentialRow, type ArcaEnvironment } from '../actions.server';
import { ARCA_ENVIRONMENT_LABELS } from '../constants';
import { ArcaCertificateUpload } from './_ArcaCertificateUpload';
import { ArcaCompanyCuitNotice } from './_ArcaCompanyCuitNotice';
import { ArcaImportKeyPair } from './_ArcaImportKeyPair';

interface Props {
  credentials: ArcaCredentialRow[];
  companyId: string;
  companyCuit: string;
  companyCuitValid: boolean;
}

function downloadText(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/x-pem-file' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Revocar en el mismo tick puede cancelar la descarga en algunos navegadores
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ArcaCsrWizard({ credentials, companyId, companyCuit, companyCuitValid }: Props) {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const [environment, setEnvironment] = useState<ArcaEnvironment>('HOMOLOGACION');
  const [alias, setAlias] = useState('contable');
  const [credentialId, setCredentialId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const existing = credentials.find((c) => c.environment === environment);
  const fileAlias = alias.trim().replace(/\s+/g, '-');

  const generate = useMutation({
    mutationFn: async () => unwrapActionResult(await generateArcaCsr({ environment, alias })),
    onSuccess: ({ credentialId: id, csrPem }) => {
      downloadText(`arca-${fileAlias}.csr`, csrPem);
      setCredentialId(id);
      toast.success('Solicitud generada: se descargó el archivo .csr');
      router.refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!hasPermission('commercial.arca', 'create')) return null;

  const requestGenerate = () => (existing ? setConfirmOpen(true) : generate.mutate());

  return (
    <Card>
      <CardHeader>
        <CardTitle>Configurar un certificado</CardTitle>
        <CardDescription>
          {companyCuitValid ? `CUIT de la empresa: ${companyCuit}` : 'Hace falta un CUIT válido en los datos de la empresa.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!companyCuitValid && <ArcaCompanyCuitNotice companyId={companyId} companyCuit={companyCuit} />}
        <section className="space-y-3">
          <h4 className="font-medium">1. Generar la solicitud</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Ambiente</Label>
              <Select value={environment} onValueChange={(v) => setEnvironment(v as ArcaEnvironment)}>
                <SelectTrigger className="w-full">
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
              <Label htmlFor="arca-alias">Alias del certificado</Label>
              <Input id="arca-alias" value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={60} />
            </div>
          </div>
          <Button
            onClick={requestGenerate}
            disabled={!companyCuitValid || generate.isPending || alias.trim().length < 3}
          >
            <Download className="mr-2 h-4 w-4" />
            {generate.isPending ? 'Generando...' : 'Generar solicitud (.csr)'}
          </Button>
        </section>

        <section className="space-y-2">
          <h4 className="font-medium">2. Pedir el certificado en ARCA</h4>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Ingresá a ARCA con clave fiscal y abrí «Administración de Certificados Digitales».</li>
            <li>Creá un nuevo certificado y subí el archivo .csr descargado.</li>
            <li>
              En «Administrador de Relaciones de Clave Fiscal» asociá el certificado al servicio «wsfe»
              (y a «ws_sr_constancia_inscripcion» para consultar el padrón).
            </li>
            <li>Descargá el certificado (.crt) que te devuelve ARCA.</li>
          </ol>
        </section>

        {/* Cargar el certificado exige permiso de edición (uploadArcaCertificate) */}
        {hasPermission('commercial.arca', 'update') && (
          <section className="space-y-3">
            <h4 className="font-medium">3. Cargar el certificado</h4>
            {credentialId ? (
              <ArcaCertificateUpload credentialId={credentialId} onDone={() => setCredentialId(null)} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Generá la solicitud para habilitar este paso, o usá el botón «Cargar certificado» de la
                tarjeta del ambiente si ya la generaste.
              </p>
            )}
          </section>
        )}

        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button variant="link" className="h-auto p-0">
              Ya tengo certificado y clave
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-3">
            <ArcaImportKeyPair cuitValid={companyCuitValid} />
          </CollapsibleContent>
        </Collapsible>
      </CardContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reemplazar la credencial existente?</AlertDialogTitle>
            <AlertDialogDescription>
              Ya hay una credencial en {ARCA_ENVIRONMENT_LABELS[environment]}. Generar una solicitud nueva
              descarta su certificado y su clave, y queda inactiva hasta cargar el certificado nuevo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => generate.mutate()}>Reemplazar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
