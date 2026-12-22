'use client';

import Link from 'next/link';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Info, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { Button } from '@/shared/components/ui/button';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { SaleReadingResult } from '../../shared/sale-from-reading';
import type { CustomerSelectItem } from '../../shared/types';
import type { InvoiceFormInput } from '../../shared/validators';
import { _CreateCustomerFromReading } from './_CreateCustomerFromReading';

const LINK_CLASS = 'font-medium text-foreground underline underline-offset-4';
const WARNING_CLASS = '[&>svg]:text-amber-600 dark:[&>svg]:text-amber-400';

interface SalesReadingNoticesProps {
  form: UseFormReturn<InvoiceFormInput>;
  reading: SaleReadingResult;
  /** Factura ya cargada con el tipo, punto de venta y número leídos. */
  duplicate: { id: string; fullNumber: string } | null;
  /** Lo que el usuario todavía no revisó. */
  pendingLabels: string[];
  onCustomerCreated: (customer: CustomerSelectItem) => void;
  /** Carga a mano con el mismo archivo, por si el bloqueo salió de un dato mal leído. */
  onLoadManually?: () => void;
}

/** Avisos de la factura de venta leída, arriba del formulario. */
export function _SalesReadingNotices({
  form,
  reading,
  duplicate: readDuplicate,
  pendingLabels,
  onCustomerCreated,
  onLoadManually,
}: SalesReadingNoticesProps) {
  const { hasPermission } = usePermissions();
  const [customerId, pointOfSaleId, voucherType, issuedNumber] = useWatch({
    control: form.control,
    name: ['customerId', 'pointOfSaleId', 'voucherType', 'issuedNumber'],
  });
  const { blockers, notices, wrongCompany, missingPointOfSale, values, issued } = reading;
  // Si el usuario corrigió esos datos, ya no es la factura que figura cargada.
  const isUnchanged =
    pointOfSaleId === values.pointOfSaleId &&
    voucherType === values.voucherType &&
    issuedNumber === issued.number;
  const duplicate = isUnchanged ? readDuplicate : null;
  const newCustomer = customerId ? null : reading.newCustomer;

  return (
    <div className="mb-6 space-y-3 empty:hidden" data-testid="reading-notices">
      {blockers.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle className="line-clamp-none">Esta factura no se puede guardar desde el archivo</AlertTitle>
          <AlertDescription>
            {blockers.map((blocker) => (
              <p key={blocker}>{blocker}.</p>
            ))}
            {onLoadManually && (
              <div className="mt-2 space-y-2">
                <p>Si algún dato se leyó mal, cargala a mano: el archivo se adjunta igual.</p>
                <Button type="button" variant="outline" size="sm" onClick={onLoadManually}>
                  Cargar a mano con el archivo
                </Button>
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {wrongCompany === 'RECEIVED_BY_US' && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle className="line-clamp-none">
            Esta factura la recibió tu empresa: corresponde a Compras
          </AlertTitle>
          <AlertDescription>
            <Link href="/dashboard/commercial/purchases/new?origen=archivo" className={LINK_CLASS}>
              Cargarla en Compras
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {wrongCompany === 'OTHER_ISSUER' && (
        <Alert className={WARNING_CLASS}>
          <TriangleAlert />
          <AlertDescription>
            La factura la emitió otro CUIT, no el de tu empresa. Revisá que te corresponda antes de
            guardarla.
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
              href={`/dashboard/commercial/invoices/${duplicate.id}`}
              target="_blank"
              className={LINK_CLASS}
            >
              Ver la factura {duplicate.fullNumber}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {missingPointOfSale && !pointOfSaleId && (
        <Alert className={WARNING_CLASS}>
          <TriangleAlert />
          <AlertDescription>
            <p>El punto de venta {missingPointOfSale} no está entre tus puntos de venta activos.</p>
            <Link href="/dashboard/commercial/points-of-sale" target="_blank" className={LINK_CLASS}>
              Ir a puntos de venta
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {newCustomer && (
        <Alert>
          <Info />
          <AlertDescription>
            <p>
              {newCustomer.name || 'El cliente'}
              {newCustomer.taxId && ` (CUIT ${newCustomer.taxId})`} no está entre tus clientes.
            </p>
            {hasPermission('commercial.clients', 'create') && (
              <_CreateCustomerFromReading customer={newCustomer} onCreated={onCustomerCreated} />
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
