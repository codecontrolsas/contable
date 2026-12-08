import { Badge } from '@/shared/components/ui/badge';
import { QUOTE_STATUS_LABELS } from './validators';

/** Badge del estado de un presupuesto (se usa en el detalle y en la ficha del cliente) */
export function QuoteStatusBadge({ status }: { status: string }) {
  const label = QUOTE_STATUS_LABELS[status] ?? status;
  switch (status) {
    case 'SENT':
      return <Badge variant="default">{label}</Badge>;
    case 'ACCEPTED':
      return <Badge variant="success">{label}</Badge>;
    case 'REJECTED':
      return <Badge variant="destructive">{label}</Badge>;
    case 'EXPIRED':
      return <Badge variant="warning">{label}</Badge>;
    case 'COMPLETED':
      return <Badge className="bg-blue-600">{label}</Badge>;
    default:
      return <Badge variant="outline">{label}</Badge>;
  }
}
