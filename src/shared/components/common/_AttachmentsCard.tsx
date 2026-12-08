'use client';

import { useRef, useState, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import moment from 'moment';
import { ExternalLink, FileText, Loader2, Trash2, Upload } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { cn } from '@/shared/lib/utils';
import { logger } from '@/shared/lib/logger';
import {
  validateAttachmentFile,
  type AttachmentItem,
  type AttachmentKind,
} from '@/shared/utils/attachments';
import { _DeleteAttachmentDialog } from './_DeleteAttachmentDialog';

export interface AttachmentsCardProps {
  title: string;
  description?: string;
  emptyText: string;
  attachments: AttachmentItem[];
  kind: AttachmentKind;
  canUpload: boolean;
  canDelete: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onDelete: (id: string) => Promise<void>;
  getUrl: (id: string) => Promise<string>;
}

const ACCEPT: Record<AttachmentKind, string> = {
  pdf: '.pdf,application/pdf',
  document: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
};

const HELP: Record<AttachmentKind, string> = {
  pdf: 'Solo PDF, hasta 10 MB',
  document: 'PDF, JPG o PNG, hasta 10 MB',
};

export function formatAttachmentSize(bytes: number | null): string {
  if (bytes === null) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function _AttachmentsCard({
  title,
  description,
  emptyText,
  attachments,
  kind,
  canUpload,
  canDelete,
  onUpload,
  onDelete,
  getUrl,
}: AttachmentsCardProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [toDelete, setToDelete] = useState<AttachmentItem | null>(null);

  const upload = async (file: File) => {
    const error = validateAttachmentFile(file, kind);
    if (error) {
      toast.error(error);
      return;
    }
    setIsUploading(true);
    try {
      await onUpload(file);
      toast.success(`"${file.name}" subido`);
      router.refresh();
    } catch (err) {
      logger.error('Error al subir adjunto', { data: { error: err } });
      toast.error(err instanceof Error ? err.message : 'No se pudo subir el archivo');
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const open = async (id: string) => {
    try {
      window.open(await getUrl(id), '_blank', 'noopener,noreferrer');
    } catch (err) {
      logger.error('Error al abrir adjunto', { data: { error: err } });
      toast.error('No se pudo abrir el archivo');
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && canUpload && !isUploading) void upload(file);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="text-lg">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {canUpload && (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT[kind]}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <Button size="sm" onClick={() => inputRef.current?.click()} disabled={isUploading}>
              {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Subir archivo
            </Button>
            <span className="text-xs text-muted-foreground">{HELP[kind]}</span>
          </div>
        )}
      </CardHeader>
      <CardContent
        onDragOver={(event) => {
          if (!canUpload) return;
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn('rounded-md transition-colors', isDragging && 'bg-muted/60 ring-2 ring-primary/40')}
      >
        {attachments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {emptyText}
            {canUpload && <span className="block pt-1">También podés arrastrar el archivo acá.</span>}
          </p>
        ) : (
          <ul className="divide-y">
            {attachments.map((attachment) => (
              <li key={attachment.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={attachment.fileName}>
                      {attachment.fileName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        moment(attachment.createdAt).format('DD/MM/YYYY HH:mm'),
                        formatAttachmentSize(attachment.fileSize),
                        attachment.uploadedByName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 self-end sm:self-auto">
                  <Button variant="outline" size="sm" onClick={() => open(attachment.id)}>
                    <ExternalLink className="mr-2 h-4 w-4" />
                    Ver
                  </Button>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setToDelete(attachment)}
                      aria-label={`Eliminar ${attachment.fileName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <_DeleteAttachmentDialog
        attachment={toDelete}
        onOpenChange={(isOpen) => !isOpen && setToDelete(null)}
        onConfirm={async (id) => {
          await onDelete(id);
          router.refresh();
        }}
      />
    </Card>
  );
}
