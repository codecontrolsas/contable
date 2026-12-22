'use client';

import { useRouter } from 'next/navigation';

import { CreatePaymentOrderModal } from '../../../payment-orders/list/components/_CreatePaymentOrderModal';
import { CreateReceiptModal } from '../../../receipts/list/components/_CreateReceiptModal';
import type { MovementDocumentKind, MovementPrefill } from '../../../../shared/bank-movement-usage/types';

interface Props {
  kind: MovementDocumentKind;
  prefill: MovementPrefill;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Abre el formulario de OP o recibo con el pago ya tomado del movimiento. */
export function _GenerateDocumentFromMovement({ kind, prefill, open, onOpenChange }: Props) {
  const router = useRouter();
  const handleSuccess = () => router.refresh();
  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) router.refresh();
  };

  return kind === 'PAYMENT_ORDER' ? (
    <CreatePaymentOrderModal
      onSuccess={handleSuccess}
      fromMovement={prefill}
      open={open}
      onOpenChange={handleOpenChange}
    />
  ) : (
    <CreateReceiptModal
      onSuccess={handleSuccess}
      fromMovement={prefill}
      open={open}
      onOpenChange={handleOpenChange}
    />
  );
}
