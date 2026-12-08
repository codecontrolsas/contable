'use client';

import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { isCreditNote } from '@/modules/commercial/shared/voucher-utils';
import type { ReceiptWithDetails } from '../../../../shared/types';

interface Props {
  documents: ReceiptWithDetails['generatedDocuments'];
}

/** ND/NC por diferencia de cambio que generó este recibo al confirmarse */
export function _ReceiptGeneratedDocuments({ documents }: Props) {
  if (documents.length === 0) return null;

  return (
    <Card data-testid="receipt-generated-documents">
      <CardHeader>
        <CardTitle className="text-lg">Comprobantes generados por diferencia de cambio</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {documents.map((doc) => (
          <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
            <div>
              <Link href={`/dashboard/commercial/invoices/${doc.id}`} className="font-medium hover:underline">
                {isCreditNote(doc.voucherType) ? 'Nota de Crédito' : 'Nota de Débito'} {doc.voucherType.slice(-1)}{' '}
                {doc.fullNumber}
              </Link>
              <div className="mt-1 flex gap-2">
                {doc.status === 'CANCELLED' && <Badge variant="destructive">Anulada</Badge>}
                {!doc.cae && doc.status !== 'CANCELLED' && <Badge variant="outline">Sin CAE</Badge>}
              </div>
            </div>
            <p className="font-medium">${doc.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
