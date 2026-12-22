'use client';

import { Badge } from '@/shared/components/ui/badge';
import type { MovementRowUsage } from '../../../../shared/bank-movement-usage/row-usage';

/** Etiquetas de la descripción: documento que falta o borrador que lo reserva. */
export function _MovementUsageLabels({ usage }: { usage?: MovementRowUsage }) {
  if (!usage) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {usage.pendingDocument === 'PAYMENT_ORDER' && (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">
          Falta orden de pago
        </Badge>
      )}
      {usage.pendingDocument === 'RECEIPT' && (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">
          Falta recibo
        </Badge>
      )}
      {usage.reservedBy && (
        <Badge variant="outline" className="border-blue-300 bg-blue-50 text-blue-700">
          Reservado por {usage.reservedBy} (borrador)
        </Badge>
      )}
    </div>
  );
}
