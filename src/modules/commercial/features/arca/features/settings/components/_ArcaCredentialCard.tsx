'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import moment from 'moment';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, Trash2, Upload } from 'lucide-react';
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
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';

import { unwrapActionResult } from '@/shared/utils/action-result';

import {
  activateArcaCredential,
  deleteArcaCredential,
  type ArcaCredentialRow,
  type ArcaEnvironment,
} from '../actions.server';
import { ARCA_ENVIRONMENT_LABELS } from '../constants';
import { ArcaCertificateUpload } from './_ArcaCertificateUpload';

interface Props {
  environment: ArcaEnvironment;
  credential: ArcaCredentialRow | null;
}

const EXPIRY_WARNING_DAYS = 30;

export function ArcaCredentialCard({ environment, credential }: Props) {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const activate = useMutation({
    mutationFn: async (id: string) => unwrapActionResult(await activateArcaCredential(id)),
    onSuccess: () => {
      toast.success('Credencial activada');
      router.refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => unwrapActionResult(await deleteArcaCredential(id)),
    onSuccess: () => {
      toast.success('Credencial eliminada');
      setDeleteOpen(false);
      router.refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const daysLeft = credential?.certificateExpiresAt
    ? moment(credential.certificateExpiresAt).diff(moment(), 'days')
    : null;
  const expiresSoon = daysLeft !== null && daysLeft >= 0 && daysLeft < EXPIRY_WARNING_DAYS;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{ARCA_ENVIRONMENT_LABELS[environment]}</CardTitle>
          {credential && <StatusBadge credential={credential} />}
        </div>
        <CardDescription>
          {credential ? `CUIT ${credential.cuit}${credential.alias ? ` · ${credential.alias}` : ''}` : 'Sin configurar'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!credential && (
          <p className="text-sm text-muted-foreground">
            Generá una solicitud de certificado con el asistente de abajo para empezar.
          </p>
        )}

        {credential?.status === 'PENDING_CERT' && (
          <p className="text-sm text-muted-foreground">
            Solicitud generada. Falta cargar el certificado (.crt) que emite ARCA.
          </p>
        )}

        {credential?.certificateExpiresAt && (
          <p
            className={`flex items-center gap-2 text-sm ${
              expiresSoon || credential.status === 'EXPIRED'
                ? 'font-medium text-yellow-600 dark:text-yellow-500'
                : 'text-muted-foreground'
            }`}
          >
            {expiresSoon || credential.status === 'EXPIRED' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0" />
            )}
            {credential.status === 'EXPIRED' ? 'Venció' : 'Vence'} el{' '}
            {moment(credential.certificateExpiresAt).format('DD/MM/YYYY')}
            {expiresSoon && ` (faltan ${daysLeft} días)`}
          </p>
        )}

        {credential && (
          <div className="flex flex-wrap gap-2">
            {hasPermission('commercial.arca', 'update') && (
              <>
                {credential.status === 'READY' && !credential.isActive && (
                  <Button size="sm" onClick={() => activate.mutate(credential.id)} disabled={activate.isPending}>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Activar
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setUploadOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" />
                  {credential.status === 'PENDING_CERT' ? 'Cargar certificado' : 'Reemplazar certificado'}
                </Button>
              </>
            )}
            {hasPermission('commercial.arca', 'delete') && (
              <Button size="sm" variant="outline" className="text-destructive" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="mr-2 h-4 w-4" />
                Eliminar
              </Button>
            )}
          </div>
        )}
      </CardContent>

      {credential && (
        <>
          <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
              <DialogHeader>
                <DialogTitle>Cargar certificado - {ARCA_ENVIRONMENT_LABELS[environment]}</DialogTitle>
              </DialogHeader>
              <ArcaCertificateUpload credentialId={credential.id} onDone={() => setUploadOpen(false)} />
            </DialogContent>
          </Dialog>

          <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar la credencial?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se borrarán el certificado y la clave privada de {ARCA_ENVIRONMENT_LABELS[environment]}.
                  {credential.isActive && ' Es la credencial activa: no vas a poder emitir comprobantes hasta activar otra.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => remove.mutate(credential.id)} disabled={remove.isPending}>
                  Eliminar
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </Card>
  );
}

function StatusBadge({ credential }: { credential: ArcaCredentialRow }) {
  if (credential.status === 'PENDING_CERT') {
    return (
      <Badge variant="secondary" className="gap-1">
        <Clock className="h-3 w-3" />
        Esperando certificado
      </Badge>
    );
  }
  if (credential.status === 'EXPIRED') return <Badge variant="destructive">Vencida</Badge>;
  return credential.isActive ? <Badge>Activa</Badge> : <Badge variant="outline">Lista, inactiva</Badge>;
}
