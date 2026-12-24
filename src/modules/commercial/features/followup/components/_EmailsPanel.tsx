'use client';

import { Plus } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { EmailItem } from '../types';
import { _EmailCard } from './_EmailCard';

interface Props {
  emails: EmailItem[];
  onCreate: () => void;
  onEdit: (email: EmailItem) => void;
}

export function _EmailsPanel({ emails, onCreate, onEdit }: Props) {
  const { hasPermission } = usePermissions();
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Correos</h3>
        {hasPermission('commercial.followup', 'create') && (
          <Button size="sm" variant="outline" onClick={onCreate}>
            <Plus className="mr-1 h-4 w-4" />
            Correo
          </Button>
        )}
      </div>
      {emails.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay correos cargados.</p>
      ) : (
        <ul className="space-y-2">
          {emails.map((email) => (
            <_EmailCard key={email.id} email={email} onEdit={onEdit} />
          ))}
        </ul>
      )}
    </section>
  );
}
