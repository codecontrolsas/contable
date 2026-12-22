'use client';

import Link from 'next/link';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Info, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { SupplierSelectItem } from '../../list/actions.server';
import { isReadInvoice } from '../../shared/reading-form';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import type { PurchaseInvoiceReading } from '../reading.types';
import { _CreateSupplierFromReading } from './_CreateSupplierFromReading';

const LINK_CLASS = 'font-medium text-foreground underline underline-offset-4';
const WARNING_CLASS = '[&>svg]:text-amber-600 dark:[&>svg]:text-amber-400';

interface ReadingNoticesProps {
  form: UseFormReturn<PurchaseInvoiceFormInput>;
  reading: PurchaseInvoiceReading;
  /** Lo que el usuario todavía no revisó. */
  pendingLabels: string[];
  onSupplierCreated: (supplier: SupplierSelectItem) => void;
}

/** Avisos de la lectura, arriba del formulario. */
export function _ReadingNotices({
  form,
  reading,
  pendingLabels,
  onSupplierCreated,
}: ReadingNoticesProps) {
  const { hasPermission } = usePermissions();
  const [supplierId, voucherType, pointOfSale, number] = useWatch({
    control: form.control,
    name: ['supplierId', 'voucherType', 'pointOfSale', 'number'],
  });
  const { wrongCompany, notices } = reading;
  // Si el usuario corrigió esos datos, ya no es la factura que figura cargada.
  const isUnchanged = isReadInvoice(reading.values ?? {}, {
    supplierId,
    voucherType,
    pointOfSale,
    number,
  });
  const duplicate = isUnchanged ? reading.duplicate : null;
  const newSupplier = supplierId ? null : reading.newSupplier;

  return (
    <div className="mb-6 space-y-3 empty:hidden" data-testid="reading-notices">
      {wrongCompany === 'ISSUED_BY_US' && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle className="line-clamp-none">
            Esta factura la emitió tu empresa: corresponde a Ventas
          </AlertTitle>
          <AlertDescription>
            <Link href="/dashboard/commercial/invoices/new?origen=archivo" className={LINK_CLASS}>
              Ir a nueva factura de venta
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {wrongCompany === 'OTHER_RECIPIENT' && (
        <Alert className={WARNING_CLASS}>
          <TriangleAlert />
          <AlertDescription>
            La factura está a nombre de otro CUIT, no del de tu empresa. Revisá que te corresponda
            antes de guardarla.
          </AlertDescription>
        </Alert>
      )}

      {duplicate && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle className="line-clamp-none">Esta factura ya está cargada</AlertTitle>
          <AlertDescription>
            {/* En otra pestaña, para no perder lo que se está cargando. */}
            <Link
              href={`/dashboard/commercial/purchases/${duplicate.id}`}
              target="_blank"
              className={LINK_CLASS}
            >
              Ver la factura {duplicate.fullNumber}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {newSupplier && (
        <Alert>
          <Info />
          <AlertDescription>
            <p>
              {newSupplier.businessName || 'El emisor'} (CUIT {newSupplier.taxId}) no está entre tus
              proveedores activos.
            </p>
            {hasPermission('commercial.suppliers', 'create') && (
              <_CreateSupplierFromReading supplier={newSupplier} onCreated={onSupplierCreated} />
            )}
          </AlertDescription>
        </Alert>
      )}

      {pendingLabels.length > 0 && (
        <Alert className={WARNING_CLASS}>
          <TriangleAlert />
          <AlertDescription>
            <p>
              Revisá {pendingLabels.length} {pendingLabels.length === 1 ? 'dato' : 'datos'}:{' '}
              {pendingLabels.join(', ')}.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {notices.length > 0 && (
        <Alert>
          <Info />
          <AlertDescription>
            {notices.map((notice, index) => (
              <p key={index}>{notice}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
