'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Checkbox } from '@/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import type { FollowupTarget } from '@/modules/commercial/shared/followup/types';
import { addEntityContact, updateEntityContact } from '../actions.server';
import { entityContactSchema, type EntityContact, type EntityContactInput } from '../validators';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: FollowupTarget;
  contact?: EntityContact | null;
  onSuccess: () => void;
}

const emptyValues: EntityContactInput = { firstName: '', lastName: '', email: '', phone: '', position: '', isPrimary: false };

export function _EntityContactFormDialog({ open, onOpenChange, target, contact, onSuccess }: Props) {
  const isEditing = !!contact;
  const form = useForm<EntityContactInput>({ resolver: zodResolver(entityContactSchema), defaultValues: emptyValues });

  useEffect(() => {
    if (!open) return;
    form.reset(
      contact
        ? {
            firstName: contact.firstName,
            lastName: contact.lastName,
            email: contact.email ?? '',
            phone: contact.phone ?? '',
            position: contact.position ?? '',
            isPrimary: contact.isPrimary,
          }
        : emptyValues
    );
  }, [open, contact, form]);

  const onSubmit = async (data: EntityContactInput) => {
    try {
      const result = contact ? await updateEntityContact(contact.id, data) : await addEntityContact(target, data);
      if (!result.ok) return toast.error(result.error);
      toast.success(isEditing ? 'Contacto actualizado' : 'Contacto agregado');
      onSuccess();
      onOpenChange(false);
    } catch {
      toast.error('Error al guardar el contacto');
    }
  };

  const textField = (name: 'firstName' | 'lastName' | 'email' | 'phone' | 'position', label: string, placeholder: string) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input placeholder={placeholder} type={name === 'email' ? 'email' : 'text'} {...field} value={field.value ?? ''} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Editar contacto' : 'Agregar contacto'}</DialogTitle>
          <DialogDescription>
            {isEditing ? 'Modifica los datos del contacto' : 'Completa los datos del nuevo contacto'}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {textField('firstName', 'Nombre *', 'Juan')}
              {textField('lastName', 'Apellido *', 'Pérez')}
            </div>
            {textField('email', 'Email', 'juan@empresa.com')}
            <div className="grid gap-4 sm:grid-cols-2">
              {textField('phone', 'Teléfono', '+54 XXX XXX-XXXX')}
              {textField('position', 'Cargo', 'Gerente')}
            </div>
            {!isEditing && (
              <FormField
                control={form.control}
                name="isPrimary"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2 space-y-0">
                    <FormControl>
                      <Checkbox checked={!!field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                    </FormControl>
                    <FormLabel className="font-normal">Contacto principal</FormLabel>
                  </FormItem>
                )}
              />
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Guardando...' : isEditing ? 'Guardar cambios' : 'Agregar contacto'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
