'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { authClient } from '@/shared/lib/auth-client';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Checkbox } from '@/shared/components/ui/checkbox';
import { Label } from '@/shared/components/ui/label';
import { PasswordInput } from '@/shared/components/ui/password-input';

import { changePasswordErrorMessage } from '../password-errors';
import { type ChangePasswordInput, changePasswordSchema } from '../schema';

const EMPTY: ChangePasswordInput = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
  revokeOtherSessions: true,
};

const FIELDS = [
  { name: 'currentPassword', label: 'Contraseña actual', autoComplete: 'current-password' },
  { name: 'newPassword', label: 'Contraseña nueva', autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Repetir la contraseña nueva', autoComplete: 'new-password' },
] as const;

/**
 * Se cambia con el cliente de Better Auth (no con una server action): si se cierran las otras
 * sesiones, Better Auth crea una sesión nueva y su cookie tiene que llegar al navegador.
 */
export function _ProfilePasswordForm() {
  const [submitting, setSubmitting] = useState(false);
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY,
  });
  const { errors } = form.formState;

  const onSubmit = async (values: ChangePasswordInput) => {
    setSubmitting(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: values.revokeOtherSessions,
      });
      if (error) {
        toast.error(changePasswordErrorMessage(error));
        return;
      }
      toast.success('Contraseña actualizada');
      form.reset(EMPTY);
    } catch {
      // Fallo de red: better-fetch no lo convierte en `error`
      toast.error(changePasswordErrorMessage(null));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contraseña</CardTitle>
        <CardDescription>Mínimo 8 caracteres, con al menos una mayúscula y un número.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {FIELDS.map((field) => (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={field.name}>{field.label}</Label>
              <PasswordInput
                id={field.name}
                autoComplete={field.autoComplete}
                {...form.register(field.name)}
                disabled={submitting}
              />
              {errors[field.name] && <p className="text-sm text-destructive">{errors[field.name]?.message}</p>}
            </div>
          ))}
          <Controller
            control={form.control}
            name="revokeOtherSessions"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="revokeOtherSessions"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  disabled={submitting}
                />
                <Label htmlFor="revokeOtherSessions" className="font-normal">
                  Cerrar sesión en los otros dispositivos
                </Label>
              </div>
            )}
          />
          <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Cambiar contraseña
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
