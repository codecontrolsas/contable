'use client';

import moment from 'moment';
import { MoreHorizontal } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { crmActivityTypeLabels } from '@/shared/utils/mappers';
import type { ActivityItem } from '../types';
import { activityIcons } from './activity-icons';

interface Props {
  activity: ActivityItem;
  canUpdate: boolean;
  canDelete: boolean;
  onEdit: (activity: ActivityItem) => void;
  onDelete: (activity: ActivityItem) => void;
}

export function _TimelineItem({ activity, canUpdate, canDelete, onEdit, onDelete }: Props) {
  const date = moment(activity.occurredAt).format('DD/MM HH:mm');

  // Los eventos automáticos van en chico y sin menú
  if (activity.type === 'SYSTEM') {
    return (
      <li className="flex gap-2 py-1.5 text-xs text-muted-foreground">
        <span className="w-24 shrink-0">{date}</span>
        <span className="min-w-0">
          {activity.summary}
          {activity.agreements && <span className="block italic">{activity.agreements}</span>}
        </span>
      </li>
    );
  }

  const Icon = activityIcons[activity.type];
  return (
    <li className="flex gap-3 py-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-label={crmActivityTypeLabels[activity.type]} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-medium">
          {crmActivityTypeLabels[activity.type]}
          {activity.contact && ` con ${activity.contact.name}`}
          <span className="ml-2 text-xs font-normal text-muted-foreground">{date}</span>
        </p>
        <p className="text-sm">{activity.summary}</p>
        {activity.agreements && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">Quedamos: {activity.agreements}</p>
        )}
      </div>
      {(canUpdate || canDelete) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Acciones de la actividad">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canUpdate && <DropdownMenuItem onClick={() => onEdit(activity)}>Editar</DropdownMenuItem>}
            {canDelete && <DropdownMenuItem onClick={() => onDelete(activity)}>Eliminar</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}
