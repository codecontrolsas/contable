'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ExternalLink, FileText } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { withDocumentType } from '@/shared/lib/document-ai/limits';
import { cn } from '@/shared/lib/utils';

/** Archivo elegido: al costado desde `lg`; en pantallas chicas arriba y plegable. */
export function _FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(withDocumentType(file));
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const isPdf = withDocumentType(file).type === 'application/pdf';

  return (
    <Card className={cn(
        'min-w-0 gap-0 overflow-hidden p-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)]',
        isPdf && 'lg:h-[calc(100vh-6rem)]'
      )}>
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>
          {file.name}
        </p>
        {url && (
          <Button asChild variant="ghost" size="sm">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-1 h-4 w-4" />
              Abrir archivo
            </a>
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-expanded={isOpen}
          aria-controls="purchase-file-preview"
          aria-label={isOpen ? 'Ocultar archivo' : 'Ver archivo'}
          onClick={() => setIsOpen((open) => !open)}
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')} />
        </Button>
      </div>

      <div
        id="purchase-file-preview"
        className={cn(
          'max-h-[60vh] min-h-0 overflow-auto bg-muted/30 lg:block lg:h-auto lg:max-h-none lg:flex-1',
          isPdf && 'h-[60vh]',
          !isOpen && 'hidden'
        )}
      >
        {url &&
          (isPdf ? (
            <iframe src={url} title={`Vista previa de ${file.name}`} className="h-full w-full" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- es un archivo local, sin URL pública
            <img src={url} alt={`Vista previa de ${file.name}`} className="mx-auto h-auto w-full" />
          ))}
      </div>
    </Card>
  );
}
