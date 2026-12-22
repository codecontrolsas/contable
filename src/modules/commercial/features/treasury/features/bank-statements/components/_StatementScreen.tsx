'use client';

import { useStatementReading } from '../hooks/useStatementReading';
import { _StatementReadingProgress } from './_StatementReadingProgress';
import { _StatementReview } from './_StatementReview';
import { _StatementUploader } from './_StatementUploader';

interface Props {
  bankAccountId: string;
  providerLabel: string;
}

/** Subir → leer hoja por hoja → revisar → aplicar. */
export function _StatementScreen({ bankAccountId, providerLabel }: Props) {
  const reading = useStatementReading(bankAccountId);
  const { state } = reading;

  if (state.status === 'reading' || state.status === 'failed') {
    return (
      <_StatementReadingProgress
        state={state}
        providerLabel={providerLabel}
        onRetry={reading.retry}
        onAuthorize={reading.authorize}
        onCancel={reading.reset}
      />
    );
  }

  if (state.status === 'done') {
    return (
      <_StatementReview
        bankAccountId={bankAccountId}
        uploadKey={state.uploadKey}
        fileName={reading.fileName}
        pages={state.pages}
        onOtherFile={reading.reset}
      />
    );
  }

  return (
    <_StatementUploader providerLabel={providerLabel} uploading={state.status === 'uploading'} onFile={reading.start} />
  );
}
