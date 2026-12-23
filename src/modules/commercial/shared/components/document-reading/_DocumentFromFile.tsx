'use client';

import { Fragment, useState, type ReactNode } from 'react';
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
import {
  createReadingRequests,
  sendReading,
  type ReadingRequest,
} from '@/modules/commercial/shared/document-reading/reading-requests';
import type { ReadDocumentResult } from '@/modules/commercial/shared/document-reading/types';
import { _FilePreview } from './_FilePreview';
import { _ReadingError } from './_ReadingError';

interface DocumentFromFileProps<D, T> {
  /** Nombre del lector configurado (Claude, MiniMax, Grok o DeepSeek). */
  providerLabel: string;
  /** Esta pantalla: al cancelar una lectura se vuelve a ella. */
  fromFileUrl: string;
  /** Carga manual, sin archivo: el enlace "Cargar a mano" va a esta ruta. */
  manualUrl?: string;
  /** Carga manual, sin archivo, en esta misma pantalla: si se da, reemplaza a `manualUrl`. */
  manualWithoutFile?: () => T;
  /** Acción que lee el archivo (FormData: `file` y, si se autorizó, `alternative`). */
  send: (formData: FormData) => Promise<ReadDocumentResult<D>>;
  /** Arma lo que necesita el formulario con lo leído. */
  build: (file: File, data: D) => T;
  /** "Cargar a mano" tras un error: el formulario vacío, con el archivo para adjuntarlo. */
  manual: (file: File) => T;
  /** `loadManually` deja lo leído y pasa a la carga a mano con el mismo archivo. */
  renderForm: (reading: T, actions: { loadManually: () => void }) => ReactNode;
}

/** Carga desde archivo: elegir → leyendo → revisar, o error con sus salidas. */
export function _DocumentFromFile<D, T>({
  providerLabel,
  fromFileUrl,
  manualUrl,
  manualWithoutFile,
  send,
  build,
  manual,
  renderForm,
}: DocumentFromFileProps<D, T>) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [manualReading, setManualReading] = useState<T | null>(null);
  const [requests] = useState(createReadingRequests);

  const reading = useMutation({
    mutationFn: async (request: ReadingRequest) => {
      const result = await sendReading(request, { prepare: downscaleImage, send });
      return result.ok ? { ok: true as const, reading: build(request.file, result.data) } : result;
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
    setManualReading(null);
    setFile(null);
  };

  const cancel = () => {
    requests.cancel();
    chooseAnother(); // al soltar la mutación, un resultado tardío ya no llega a la pantalla
    // Next ejecuta las server actions de a una: navegar descarta la que está en curso. Sin esto,
    // guardar o volver a leer esperaría a que termine la lectura cancelada.
    router.replace(fromFileUrl, { scroll: false });
  };

  // Lo leído y la carga a mano son formularios distintos: al pasar de uno al otro se arma de nuevo.
  const form = (formReading: T) => (
    <Fragment key={manualReading ? 'manual' : 'read'}>
      {renderForm(formReading, { loadManually: () => file && setManualReading(manual(file)) })}
    </Fragment>
  );

  if (!file && manualReading) return form(manualReading);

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
          {manualWithoutFile ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setManualReading(manualWithoutFile())}
            >
              Cargar a mano
            </Button>
          ) : (
            manualUrl && (
              <Button asChild variant="ghost" size="sm">
                <Link href={manualUrl}>Cargar a mano</Link>
              </Button>
            )
          )}
        </div>
      </Card>
    );
  }

  const result = reading.data;
  const formReading = manualReading ?? (result?.ok ? result.reading : null);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <_FilePreview file={file} />
      <div className="min-w-0">
        {formReading ? (
          form(formReading)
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
            onManual={() => setManualReading(manual(file))}
            onOtherFile={chooseAnother}
          />
        )}
      </div>
    </div>
  );
}
