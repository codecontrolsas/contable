'use client';

import { _AttachmentsCard } from '@/shared/components/common/_AttachmentsCard';
import { usePermissions } from '@/shared/hooks/usePermissions';
import type { AttachmentItem } from '@/shared/utils/attachments';
import {
  deleteClientAttachment,
  getClientAttachmentUrl,
  uploadClientAttachment,
} from '../attachment-actions.server';

interface Props {
  clientId: string;
  attachments: AttachmentItem[];
}

export function _DocumentsTab({ clientId, attachments }: Props) {
  const { hasPermission } = usePermissions();

  return (
    <_AttachmentsCard
      title="Documentos del cliente"
      description="Constancia de inscripción y otros papeles del cliente."
      emptyText="Todavía no hay documentos. Subí la constancia de inscripción u otros papeles del cliente."
      attachments={attachments}
      kind="document"
      canUpload={hasPermission('commercial.clients', 'update')}
      canDelete={hasPermission('commercial.clients', 'delete')}
      onUpload={(file) => {
        const formData = new FormData();
        formData.append('clientId', clientId);
        formData.append('file', file);
        return uploadClientAttachment(formData);
      }}
      onDelete={deleteClientAttachment}
      getUrl={getClientAttachmentUrl}
    />
  );
}
