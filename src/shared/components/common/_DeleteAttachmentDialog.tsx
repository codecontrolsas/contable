'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { logger } from '@/shared/lib/logger';
import type { AttachmentItem } from '@/shared/utils/attachments';
import type { ActionResult } from '@/shared/utils/action-result';

interface Props {
  attachment: AttachmentItem | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (id: string) => Promise<ActionResult<unknown>>;
}

export function _DeleteAttachmentDialog({ attachment, onOpenChange, onConfirm }: Props) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirm = async (event: React.MouseEvent) => {
    event.preventDefault();
    if (!attachment) return;
    setIsDeleting(true);
    try {
      const result = await onConfirm(attachment.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Archivo eliminado');
      onOpenChange(false);
    } catch (error) {
      logger.error('Error al eliminar adjunto', { data: { error } });
      toast.error('No se pudo eliminar el archivo');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog open={attachment !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar archivo?</AlertDialogTitle>
          <AlertDialogDescription>
            Se va a eliminar &quot;{attachment?.fileName}&quot;. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Eliminar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
