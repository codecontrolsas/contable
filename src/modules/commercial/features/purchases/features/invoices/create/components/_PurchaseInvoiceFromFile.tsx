'use client';

import { _DocumentFromFile } from '@/modules/commercial/shared/components/document-reading/_DocumentFromFile';
import type { ProductSelectItem, SupplierSelectItem } from '../../list/actions.server';
import { buildReading, manualReading } from '../../shared/reading-form';
import { readPurchaseInvoiceFile } from '../reading-actions.server';
import { _PurchaseInvoiceForm } from './_PurchaseInvoiceForm';

interface PurchaseInvoiceFromFileProps {
  suppliers: SupplierSelectItem[];
  products: ProductSelectItem[];
  providerLabel: string;
}

/** Carga de una factura de compra desde archivo. */
export function _PurchaseInvoiceFromFile({
  suppliers,
  products,
  providerLabel,
}: PurchaseInvoiceFromFileProps) {
  return (
    <_DocumentFromFile
      providerLabel={providerLabel}
      fromFileUrl="/dashboard/commercial/purchases/new?origen=archivo"
      manualUrl="/dashboard/commercial/purchases/new"
      send={readPurchaseInvoiceFile}
      build={(file, data) => buildReading(file, data, suppliers, products)}
      manual={manualReading}
      renderForm={(reading) => (
        <_PurchaseInvoiceForm suppliers={suppliers} products={products} reading={reading} />
      )}
    />
  );
}
