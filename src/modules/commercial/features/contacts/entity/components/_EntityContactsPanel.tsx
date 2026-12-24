'use client';

import { MoreHorizontal, Plus, Star } from 'lucide-react';
import { useRouter } from 'next/navigation';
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
import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { ActionResult } from '@/shared/utils/action-result';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { setPrimaryContact, unlinkEntityContact } from '../actions.server';
import type { EntityContact } from '../validators';
import { _EntityContactFormDialog } from './_EntityContactFormDialog';

interface Props {
  target: FollowupTarget;
  contacts: EntityContact[];
}

export function _EntityContactsPanel({ target, contacts }: Props) {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EntityContact | null>(null);
  const [unlinking, setUnlinking] = useState<EntityContact | null>(null);

  const canCreate = hasPermission('commercial.contacts', 'create');
  const canUpdate = hasPermission('commercial.contacts', 'update');
  const canDelete = hasPermission('commercial.contacts', 'delete');

  const run = async (action: () => Promise<ActionResult<void>>, success: string) => {
    try {
      const result = await action();
      if (!result.ok) return toast.error(result.error);
      toast.success(success);
      router.refresh();
    } catch {
      toast.error('No se pudo completar la acción');
    }
  };

  const openForm = (contact: EntityContact | null) => {
    setEditing(contact);
    setFormOpen(true);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Contactos</h3>
        {canCreate && (
          <Button size="sm" variant="outline" onClick={() => openForm(null)}>
            <Plus className="mr-1 h-4 w-4" />
            Agregar contacto
          </Button>
        )}
      </div>

      {contacts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay contactos cargados.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {contacts.map((contact) => (
            <li key={contact.id} className="flex items-start justify-between gap-2 p-3">
              <div className="min-w-0 space-y-0.5">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  {contact.isPrimary && (
                    <Star className="h-4 w-4 fill-yellow-400 text-yellow-500" aria-label="Contacto principal" />
                  )}
                  <span className="truncate">
                    {contact.firstName} {contact.lastName}
                  </span>
                </p>
                {contact.position && <p className="text-xs text-muted-foreground">{contact.position}</p>}
                <p className="break-all text-xs text-muted-foreground">
                  {[contact.email, contact.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                </p>
              </div>
              {(canUpdate || canDelete) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Acciones del contacto">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {canUpdate && <DropdownMenuItem onClick={() => openForm(contact)}>Editar</DropdownMenuItem>}
                    {canUpdate && !contact.isPrimary && (
                      <DropdownMenuItem
                        onClick={() => run(() => setPrimaryContact(contact.id), 'Contacto principal actualizado')}
                      >
                        Hacer principal
                      </DropdownMenuItem>
                    )}
                    {canDelete && <DropdownMenuItem onClick={() => setUnlinking(contact)}>Desvincular</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}

      <_EntityContactFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        target={target}
        contact={editing}
        onSuccess={() => router.refresh()}
      />

      <AlertDialog open={!!unlinking} onOpenChange={(open) => !open && setUnlinking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desvincular contacto?</AlertDialogTitle>
            <AlertDialogDescription>
              {unlinking?.firstName} {unlinking?.lastName} dejará de estar asociado a esta empresa. El contacto no se
              elimina.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const contact = unlinking;
                setUnlinking(null);
                if (contact) void run(() => unlinkEntityContact(contact.id), 'Contacto desvinculado');
              }}
            >
              Desvincular
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
