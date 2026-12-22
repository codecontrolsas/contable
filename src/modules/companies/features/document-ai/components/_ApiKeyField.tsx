'use client';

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
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';

interface Props {
  providerLabel: string;
  last4: string | null;
  unreadable: boolean;
  /** Clave escrita (todavía sin guardar) */
  value: string;
  /** La clave guardada se va a quitar al guardar */
  cleared: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onClear: () => void;
  onUndoClear: () => void;
}

export function _ApiKeyField({
  providerLabel,
  last4,
  unreadable,
  value,
  cleared,
  disabled,
  onChange,
  onClear,
  onUndoClear,
}: Props) {
  const [changing, setChanging] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const hasSaved = last4 !== null && !cleared;
  const showInput = !hasSaved || changing;

  return (
    <div className="space-y-2">
      <Label>Clave de {providerLabel}</Label>
      {unreadable && (
        <p className="text-sm text-destructive">La clave guardada no se puede leer: volvé a cargarla</p>
      )}
      {cleared && (
        <p className="text-sm text-muted-foreground">
          La clave se quita al guardar.{' '}
          <button type="button" className="underline" onClick={onUndoClear} disabled={disabled}>
            Deshacer
          </button>
        </p>
      )}
      {hasSaved && !changing && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm">•••• {last4}</span>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setChanging(true)}>
            Cambiar
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setConfirmOpen(true)}>
            Quitar
          </Button>
        </div>
      )}
      {showInput && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="password"
            autoComplete="off"
            className="max-w-md"
            placeholder={`Pegá la clave de ${providerLabel}`}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
          {changing && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange('');
                setChanging(false);
              }}
            >
              Cancelar
            </Button>
          )}
        </div>
      )}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Quitar la clave de {providerLabel}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra al guardar. Sin clave no se pueden leer facturas con {providerLabel}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                onClear();
                onChange('');
                setChanging(false);
                setConfirmOpen(false);
              }}
            >
              Quitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
