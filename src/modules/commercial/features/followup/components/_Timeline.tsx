'use client';

import { useId, useState } from 'react';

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
import { Label } from '@/shared/components/ui/label';
import { Switch } from '@/shared/components/ui/switch';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { deleteActivity } from '../activity-actions.server';
import type { ActivityItem } from '../types';
import { _TimelineItem } from './_TimelineItem';
import { useFollowupAction } from './useFollowupAction';

interface Props {
  activities: ActivityItem[];
  onEdit: (activity: ActivityItem) => void;
}

export function _Timeline({ activities, onEdit }: Props) {
  const run = useFollowupAction();
  const onlyMineId = useId();
  const { hasPermission } = usePermissions();
  const [onlyMine, setOnlyMine] = useState(false);
  const [deleting, setDeleting] = useState<ActivityItem | null>(null);
  const visible = onlyMine ? activities.filter((a) => a.type !== 'SYSTEM') : activities;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Historial</h3>
        <div className="flex items-center gap-2">
          <Switch id={onlyMineId} checked={onlyMine} onCheckedChange={setOnlyMine} />
          <Label htmlFor={onlyMineId} className="text-xs font-normal">
            Solo lo que cargué yo
          </Label>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Todavía no hay actividad registrada.</p>
      ) : (
        <ul className="divide-y">
          {visible.map((activity) => (
            <_TimelineItem
              key={activity.id}
              activity={activity}
              canUpdate={hasPermission('commercial.followup', 'update')}
              canDelete={hasPermission('commercial.followup', 'delete')}
              onEdit={onEdit}
              onDelete={setDeleting}
            />
          ))}
        </ul>
      )}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la actividad?</AlertDialogTitle>
            <AlertDialogDescription>&quot;{deleting?.summary}&quot; se va a borrar del historial.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = deleting;
                setDeleting(null);
                if (target) void run(() => deleteActivity(target.id), 'Actividad eliminada');
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
