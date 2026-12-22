'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';

import { assignBankMovementAccount, getAccountsForBankMovement } from '../../../bank-movements/actions.server';

interface Props {
  movementId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Elige la cuenta contable contrapartida y crea el asiento propio del movimiento. */
export function _AssignAccountDialog({ movementId, open, onOpenChange }: Props) {
  const router = useRouter();
  const [accountId, setAccountId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts-for-bank-movement'],
    queryFn: getAccountsForBankMovement,
    enabled: open,
  });

  const handleAssign = async () => {
    setIsSaving(true);
    try {
      const result = await assignBankMovementAccount(movementId, accountId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Asiento N° ${result.data.entryNumber} creado`);
      onOpenChange(false);
      router.refresh();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar cuenta contable</DialogTitle>
          <DialogDescription>
            Se crea el asiento del movimiento con la fecha del movimiento y la cuenta que elijas como contrapartida.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>Cuenta contable</Label>
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar cuenta" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.code} - {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancelar
          </Button>
          <Button onClick={handleAssign} disabled={!accountId || isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Asignar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
