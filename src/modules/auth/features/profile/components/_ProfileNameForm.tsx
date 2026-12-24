'use client';

import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { authClient } from '@/shared/lib/auth-client';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { unwrapActionResult } from '@/shared/utils/action-result';

import { updateProfileName } from '../actions.server';
import { type ProfileNameInput, profileNameSchema } from '../schema';

interface Props {
  firstName: string;
  lastName: string;
  email: string;
}

export function _ProfileNameForm({ firstName, lastName, email }: Props) {
  const router = useRouter();
  const { refetch } = authClient.useSession();
  const form = useForm<ProfileNameInput>({
    resolver: zodResolver(profileNameSchema),
    defaultValues: { firstName, lastName },
  });

  const save = useMutation({
    mutationFn: async (values: ProfileNameInput) => unwrapActionResult(await updateProfileName(values)),
    onSuccess: (_data, values) => {
      toast.success('Datos guardados');
      form.reset(values);
      void refetch();
      router.refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const { errors, isDirty } = form.formState;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos personales</CardTitle>
        <CardDescription>Tu nombre se muestra en el menú y en lo que registrás en el sistema.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((values) => save.mutate(values))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">Nombre</Label>
              <Input id="firstName" {...form.register('firstName')} disabled={save.isPending} />
              {errors.firstName && <p className="text-sm text-destructive">{errors.firstName.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Apellido</Label>
              <Input id="lastName" {...form.register('lastName')} disabled={save.isPending} />
              {errors.lastName && <p className="text-sm text-destructive">{errors.lastName.message}</p>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" value={email} disabled readOnly />
            <p className="text-xs text-muted-foreground">El email no se puede cambiar desde acá.</p>
          </div>
          <Button type="submit" disabled={save.isPending || !isDirty} className="w-full sm:w-auto">
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
