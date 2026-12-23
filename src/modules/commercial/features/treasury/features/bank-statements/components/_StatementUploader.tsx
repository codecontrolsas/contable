'use client';

import { Loader2 } from 'lucide-react';

import { _FileDropzone } from '@/shared/components/common/_FileDropzone';
import { Card } from '@/shared/components/ui/card';
import { DOCUMENT_MIME_TYPES, documentFileError } from '@/shared/lib/document-ai/limits';

interface Props {
  providerLabel: string;
  uploading: boolean;
  onFile: (file: File) => void;
}

/** Elegir el archivo del resumen (PDF o imagen). */
export function _StatementUploader({ providerLabel, uploading, onFile }: Props) {
  if (uploading) {
    return (
      <Card className="items-center gap-3 p-8 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p role="status" className="font-medium">
          Subiendo el resumen...
        </p>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-2xl gap-4 p-6">
      <_FileDropzone
        accept={DOCUMENT_MIME_TYPES.join(',')}
        validate={documentFileError}
        helpText="PDF, JPG, PNG o WEBP (hasta 10 MB, máximo 8 hojas)"
        onFileSelect={onFile}
      />
      <p className="text-sm text-muted-foreground">El archivo se envía a {providerLabel} para leerlo.</p>
    </Card>
  );
}
