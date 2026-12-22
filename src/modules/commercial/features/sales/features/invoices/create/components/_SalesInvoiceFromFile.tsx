'use client';

import type { ComponentProps } from 'react';
import { _DocumentFromFile } from '@/modules/commercial/shared/components/document-reading/_DocumentFromFile';
import { saleFormFromReading, type IssuedFields } from '../../shared/sale-from-reading';
import { readSalesInvoiceFile } from '../reading-actions.server';
import { InvoiceForm } from './_InvoiceForm';

/** "Cargar a mano": factura ya emitida, con número y CAE por completar (nunca el próximo número). */
const EMPTY_ISSUED: IssuedFields = { number: '', cae: '', caeExpiryDate: undefined };

type FormProps = ComponentProps<typeof InvoiceForm>;

interface SalesInvoiceFromFileProps {
  customers: FormProps['customers'];
  pointsOfSale: FormProps['pointsOfSale'];
  products: FormProps['products'];
  providerLabel: string;
}

/** El archivo (si se eligió) y, si se leyó, lo leído; sin lectura es la carga a mano. */
interface SalesFileReading {
  file: File | null;
  reading: NonNullable<FormProps['reading']> | null;
}

/** Carga de una factura de venta ya emitida desde archivo. */
export function _SalesInvoiceFromFile({
  customers,
  pointsOfSale,
  products,
  providerLabel,
}: SalesInvoiceFromFileProps) {
  const formProps = { customers, pointsOfSale, products };

  return (
    <_DocumentFromFile
      providerLabel={providerLabel}
      fromFileUrl="/dashboard/commercial/invoices/new?origen=archivo"
      send={readSalesInvoiceFile}
      build={(file, { reading, companyTaxId, duplicate }): SalesFileReading => ({
        file,
        reading: {
          result: saleFormFromReading(reading, { companyTaxId, customers, pointsOfSale, products }),
          file,
          duplicate,
        },
      })}
      manual={(file): SalesFileReading => ({ file, reading: null })}
      // Sin archivo también es una factura ya emitida: el formulario de emisión asignaría otro número.
      manualWithoutFile={(): SalesFileReading => ({ file: null, reading: null })}
      renderForm={({ file, reading }, { loadManually }) => (
        <InvoiceForm
          {...formProps}
          issued={{ values: reading?.result.issued ?? EMPTY_ISSUED, readOnly: false }}
          reading={reading ? { ...reading, loadManually } : undefined}
          file={file ?? undefined}
        />
      )}
    />
  );
}
