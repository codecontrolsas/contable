'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { _FileDropzone } from '@/shared/components/common/_FileDropzone';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { DOCUMENT_AI_MESSAGES } from '@/shared/lib/document-ai/errors';
import { DOCUMENT_MIME_TYPES, documentFileError } from '@/shared/lib/document-ai/limits';
import { downscaleImage } from '@/shared/utils/downscale-image';
import type { ProductSelectItem, SupplierSelectItem } from '../../list/actions.server';
import { buildReading, manualReading } from '../../shared/reading-form';
import { readPurchaseInvoiceFile } from '../reading-actions.server';
import { createReadingRequests, sendReading, type ReadingRequest } from '@/modules/commercial/shared/document-reading/reading-requests';
import { _FilePreview } from '@/modules/commercial/shared/components/document-reading/_FilePreview';
import { _PurchaseInvoiceForm } from './_PurchaseInvoiceForm';
import { _ReadingError } from '@/modules/commercial/shared/components/document-reading/_ReadingError';

const FROM_FILE_URL = '/dashboard/commercial/purchases/new?origen=archivo';

interface PurchaseInvoiceFromFileProps {
  suppliers: SupplierSelectItem[];
  products: ProductSelectItem[];
  providerLabel: string;
}

/** Carga desde archivo: elegir → leyendo → revisar, o error con sus salidas. */
export function _PurchaseInvoiceFromFile({
  suppliers,
  products,
  providerLabel,
}: PurchaseInvoiceFromFileProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [isManual, setIsManual] = useState(false);
  const [requests] = useState(createReadingRequests);

  const reading = useMutation({
    mutationFn: async (request: ReadingRequest) => {
      const result = await sendReading(request, {
        prepare: downscaleImage,
        send: readPurchaseInvoiceFile,
      });
      return result.ok
        ? {
            ok: true as const,
            reading: buildReading(request.file, result.data, suppliers, products),
          }
        : result;
    },
    onSettled: (_data, _error, request) => requests.settle(request),
  });

  const read = (request: ReadingRequest | null) => {
    if (!request) return; // ya hay una lectura en curso
    setFile(request.file);
    reading.mutate(request);
  };

  const chooseAnother = () => {
    reading.reset();
    setFile(null);
  };

  const cancel = () => {
    requests.cancel();
    chooseAnother(); // al soltar la mutación, un resultado tardío ya no llega a la pantalla
    // Next ejecuta las server actions de a una: navegar descarta la que está en curso. Sin esto,
    // guardar o volver a leer esperaría a que termine la lectura cancelada.
    router.replace(FROM_FILE_URL, { scroll: false });
  };

  if (!file) {
    return (
      <Card className="mx-auto w-full max-w-2xl gap-4 p-6">
        <_FileDropzone
          accept={DOCUMENT_MIME_TYPES.join(',')}
          validate={documentFileError}
          helpText="PDF, JPG, PNG o WEBP (hasta 10 MB)"
          onFileSelect={(selected) => read(requests.configured(selected))}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            El archivo se envía a {providerLabel} para leerlo.
          </p>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/commercial/purchases/new">Cargar a mano</Link>
          </Button>
        </div>
      </Card>
    );
  }

  const result = reading.data;
  const formReading = isManual ? manualReading(file) : result?.ok ? result.reading : null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <_FilePreview file={file} />
      <div className="min-w-0">
        {formReading ? (
          <_PurchaseInvoiceForm suppliers={suppliers} products={products} reading={formReading} />
        ) : reading.isPending ? (
          <Card className="items-center gap-4 p-8 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            <div role="status" className="space-y-1">
              <p className="font-medium">
                Leyendo la factura con {reading.variables.alternative?.label ?? providerLabel}...
              </p>
              <p className="text-sm text-muted-foreground">
                Puede tardar un par de minutos. Después vas a poder revisar todo antes de guardar.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={cancel}>
              Cancelar
            </Button>
          </Card>
        ) : (
          <_ReadingError
            message={result && !result.ok ? result.error : DOCUMENT_AI_MESSAGES.PROVIDER_ERROR}
            alternative={result && !result.ok ? result.alternative : null}
            onRetry={() => read(requests.configured(file))}
            onAuthorize={(alternative) => read(requests.authorized(file, alternative))}
            onManual={() => setIsManual(true)}
            onOtherFile={chooseAnother}
          />
        )}
      </div>
    </div>
  );
}
