'use client';

import moment from 'moment';
import { Copy, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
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
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/shared/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { cn } from '@/shared/lib/utils';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { crmEmailStatusLabels } from '@/shared/utils/mappers';
import { discardEmail } from '../email-actions.server';
import type { EmailItem } from '../types';
import { _MarkSentDialog } from './_MarkSentDialog';
import { _ReplyDialog } from './_ReplyDialog';
import { useFollowupAction } from './useFollowupAction';

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copiado');
  } catch {
    // navigator.clipboard no existe fuera de orígenes seguros
    toast.error('No se pudo copiar');
  }
};

interface Props {
  email: EmailItem;
  /** Sin onEdit no se ofrece "Editar" (p. ej. en la pantalla Seguimiento, donde se edita desde la ficha). */
  onEdit?: (email: EmailItem) => void;
  /** Fila de lista: más chica y con el cuerpo plegado detrás de "Ver correo". */
  compact?: boolean;
}

export function _EmailCard({ email, onEdit, compact = false }: Props) {
  const run = useFollowupAction();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission('commercial.followup', 'update');
  const [dialog, setDialog] = useState<'sent' | 'reply' | 'discard' | null>(null);

  const btn = compact ? 'h-7 px-2 text-xs' : undefined;
  const when = email.status === 'REPLIED' && email.repliedAt
    ? `Respondió el ${moment(email.repliedAt).format('DD/MM')}`
    : email.status === 'SENT' && email.sentAt
      ? `Enviado el ${moment(email.sentAt).format('DD/MM')}`
      : email.sendOn
        ? `Enviar el ${moment(email.sendOn, 'YYYY-MM-DD').format('DD/MM/YYYY')}`
        : null;

  return (
    <li className={cn('rounded-md border', compact ? 'space-y-1.5 p-2' : 'space-y-2 p-3')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{email.subject}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[email.contact?.name, email.toEmail, when].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Badge variant={email.status === 'PENDING' ? 'secondary' : 'outline'}>{crmEmailStatusLabels[email.status]}</Badge>
          {canUpdate && email.status === 'PENDING' && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Acciones del correo">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onEdit && <DropdownMenuItem onClick={() => onEdit(email)}>Editar</DropdownMenuItem>}
                <DropdownMenuItem onClick={() => setDialog('discard')}>Descartar</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs">
            {compact ? 'Ver correo' : 'Ver cuerpo'}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-2 text-sm">{email.body}</div>
        </CollapsibleContent>
      </Collapsible>

      {email.replySummary && <p className="text-xs text-muted-foreground">Respuesta: {email.replySummary}</p>}

      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" className={btn} disabled={!email.toEmail} onClick={() => copy(email.toEmail ?? '')}>
          <Copy className="mr-1 h-3 w-3" />
          Copiar destinatario
        </Button>
        <Button size="sm" variant="outline" className={btn} onClick={() => copy(email.subject)}>
          <Copy className="mr-1 h-3 w-3" />
          Copiar asunto
        </Button>
        <Button size="sm" variant="outline" className={btn} onClick={() => copy(email.body)}>
          <Copy className="mr-1 h-3 w-3" />
          Copiar cuerpo
        </Button>
        {canUpdate && email.status === 'PENDING' && (
          <Button size="sm" className={btn} onClick={() => setDialog('sent')}>
            Marcar como enviado
          </Button>
        )}
        {canUpdate && email.status === 'SENT' && (
          <Button size="sm" className={btn} onClick={() => setDialog('reply')}>
            Registrar respuesta
          </Button>
        )}
      </div>

      {dialog === 'sent' && <_MarkSentDialog email={email} onClose={() => setDialog(null)} />}
      {dialog === 'reply' && <_ReplyDialog email={email} onClose={() => setDialog(null)} />}
      <AlertDialog open={dialog === 'discard'} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Descartar el correo?</AlertDialogTitle>
            <AlertDialogDescription>&quot;{email.subject}&quot; dejará de aparecer entre los correos por enviar.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setDialog(null);
                void run(() => discardEmail(email.id), 'Correo descartado');
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
