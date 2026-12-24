'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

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
import { Switch } from '@/shared/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { useFollowupAction } from '@/modules/commercial/features/followup/components/useFollowupAction';
import { sequenceTriggerLabels } from '@/shared/utils/mappers';
import { deleteSequence, updateSequence } from '../../actions.server';
import type { SequenceListItem } from '../../types';
import { _SequenceFormDialog } from './_SequenceFormDialog';

interface Props {
  sequences: SequenceListItem[];
}

export function _SequencesTable({ sequences }: Props) {
  const run = useFollowupAction();
  const [editing, setEditing] = useState<SequenceListItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SequenceListItem | null>(null);

  const toggleActive = (s: SequenceListItem, isActive: boolean) =>
    run(
      () => updateSequence(s.id, { name: s.name, trigger: s.trigger, autoStart: s.autoStart, isActive, steps: s.steps }),
      isActive ? 'Secuencia activada' : 'Secuencia desactivada'
    );

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')} data-testid="new-sequence-button">
          <Plus className="mr-2 h-4 w-4" />
          Nueva secuencia
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Disparador</TableHead>
              <TableHead>Pasos</TableHead>
              <TableHead>Automática</TableHead>
              <TableHead>Activa</TableHead>
              <TableHead className="w-24 text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sequences.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                  No hay secuencias todavía.
                </TableCell>
              </TableRow>
            )}
            {sequences.map((s) => (
              <TableRow key={s.id} data-testid="sequence-row">
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>{sequenceTriggerLabels[s.trigger]}</TableCell>
                <TableCell>{s.steps.length}</TableCell>
                <TableCell>
                  <Badge variant={s.autoStart ? 'default' : 'outline'}>{s.autoStart ? 'Sí' : 'No'}</Badge>
                </TableCell>
                <TableCell>
                  <Switch
                    checked={s.isActive}
                    onCheckedChange={(checked) => toggleActive(s, checked)}
                    aria-label={`Activar ${s.name}`}
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon" aria-label={`Editar ${s.name}`} onClick={() => setEditing(s)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Eliminar ${s.name}`} onClick={() => setDeleting(s)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {editing && (
        <_SequenceFormDialog sequence={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la secuencia?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará &quot;{deleting?.name}&quot;.
              {deleting && deleting.activeRuns > 0
                ? ` Tiene ${deleting.activeRuns} en curso: se detendrán y sus compromisos pendientes se cancelarán.`
                : ' No tiene ejecuciones en curso.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const target = deleting;
                setDeleting(null);
                if (target) void run(() => deleteSequence(target.id), 'Secuencia eliminada');
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
