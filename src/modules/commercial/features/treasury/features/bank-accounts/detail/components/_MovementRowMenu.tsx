'use client';

import { BookPlus, FilePlus2, MoreHorizontal } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import type { MovementRowUsage } from '../../../../shared/bank-movement-usage/row-usage';
import type { MovementDocumentKind } from '../../../../shared/bank-movement-usage/types';

interface Props {
  usage?: MovementRowUsage;
  canCreatePaymentOrder: boolean;
  canCreateReceipt: boolean;
  canAssignAccount?: boolean;
  onAssignAccount?: (usage: MovementRowUsage) => void;
  onGenerate: (kind: MovementDocumentKind, usage: MovementRowUsage) => void;
}

/** Menú de la fila: generar OP o recibo desde el movimiento, según permisos y estado. */
export function _MovementRowMenu({ usage, canCreatePaymentOrder, canCreateReceipt, canAssignAccount, onAssignAccount, onGenerate }: Props) {
  if (!usage) return null;
  const showPaymentOrder = usage.canGeneratePaymentOrder && canCreatePaymentOrder;
  const showReceipt = usage.canGenerateReceipt && canCreateReceipt;
  const showAssign = Boolean(canAssignAccount && onAssignAccount && usage.canAssignAccount);
  if (!showPaymentOrder && !showReceipt && !showAssign) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Acciones del movimiento">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {showPaymentOrder && (
          <DropdownMenuItem onClick={() => onGenerate('PAYMENT_ORDER', usage)}>
            <FilePlus2 className="mr-2 h-4 w-4" />
            Generar orden de pago
          </DropdownMenuItem>
        )}
        {showReceipt && (
          <DropdownMenuItem onClick={() => onGenerate('RECEIPT', usage)}>
            <FilePlus2 className="mr-2 h-4 w-4" />
            Generar recibo
          </DropdownMenuItem>
        )}
        {showAssign && (
          <DropdownMenuItem onClick={() => onAssignAccount?.(usage)}>
            <BookPlus className="mr-2 h-4 w-4" />
            Asignar cuenta contable
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
