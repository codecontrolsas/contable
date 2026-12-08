'use client';

import { _AttachmentsCard } from '@/shared/components/common/_AttachmentsCard';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { AttachmentItem } from '@/shared/utils/attachments';
import {
  deleteQuoteAttachment,
  getQuoteAttachmentUrl,
  uploadQuoteAttachment,
} from '../attachment-actions.server';

interface Props {
  quoteId: string;
  attachments: AttachmentItem[];
}

export function _QuoteAttachments({ quoteId, attachments }: Props) {
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission('commercial.quotes', 'update');

  return (
    <_AttachmentsCard
      title="Documentos adjuntos"
      description="El PDF de la cotización tal como se envió al cliente. Podés guardar varias versiones."
      emptyText="Todavía no hay archivos adjuntos."
      attachments={attachments}
      kind="pdf"
      canUpload={canEdit}
      canDelete={canEdit}
      onUpload={(file) => {
        const formData = new FormData();
        formData.append('quoteId', quoteId);
        formData.append('file', file);
        return uploadQuoteAttachment(formData);
      }}
      onDelete={deleteQuoteAttachment}
      getUrl={getQuoteAttachmentUrl}
    />
  );
}
