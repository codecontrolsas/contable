'use client';

import { useRef, useState } from 'react';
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
import type { OfferedAlternative } from '../reading.types';
import { _FilePreview } from './_FilePreview';
import { _PurchaseInvoiceForm } from './_PurchaseInvoiceForm';
import { _ReadingError } from './_ReadingError';

const FROM_FILE_URL = '/dashboard/commercial/purchases/new?origen=archivo';

interface ReadingAttempt {
  file: File;
  /** Solo cuando el usuario la autorizó, para esta lectura. */
  alternative?: OfferedAlternative;
  controller: AbortController;
}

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
  // Lectura en curso: evita dos envíos y permite frenar una antes de que salga.
  const current = useRef<AbortController | null>(null);

  const reading = useMutation({
    mutationFn: async ({ file, alternative, controller }: ReadingAttempt) => {
      const formData = new FormData();
      formData.set('file', await downscaleImage(file));
      if (alternative) formData.set('alternative', alternative.id);
      controller.signal.throwIfAborted();
      const result = await readPurchaseInvoiceFile(formData);
      return result.ok
        ? { ok: true as const, reading: buildReading(file, result.data, suppliers, products) }
        : result;
    },
    onSettled: (_data, _error, { controller }) => {
      if (current.current === controller) current.current = null;
    },
  });

  const read = (nextFile: File, alternative?: OfferedAlternative) => {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setFile(nextFile);
    reading.mutate({ file: nextFile, alternative, controller });
  };

  const chooseAnother = () => {
    reading.reset();
    setFile(null);
  };

  const cancel = () => {
    current.current?.abort();
    current.current = null;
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
          onFileSelect={(selected) => read(selected)}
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
            onRetry={() => read(file)}
            onAuthorize={(alternative) => read(file, alternative)}
            onManual={() => setIsManual(true)}
            onOtherFile={chooseAnother}
          />
        )}
      </div>
    </div>
  );
}
