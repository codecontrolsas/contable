'use client';

import { useQuery } from '@tanstack/react-query';
import type { ReadStatementPage } from '@/shared/lib/document-ai';
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';

import { getStatementReview } from '../actions.server';
import { _StatementReviewBody } from './_StatementReviewBody';

interface Props {
  bankAccountId: string;
  uploadKey: string;
  fileName: string;
  pages: ReadStatementPage[];
  onOtherFile: () => void;
}

/** Arma la revisión con las hojas leídas (une, controla el saldo y cruza contra la cuenta). */
export function _StatementReview({ bankAccountId, uploadKey, fileName, pages, onOtherFile }: Props) {
  const { data, error, isPending } = useQuery({
    queryKey: ['bank-statement-review', bankAccountId, uploadKey],
    queryFn: async () => {
      const result = await getStatementReview({ bankAccountId, pages });
      if (!result.ok) throw new Error(result.error);
      return result.data;
    },
    // La revisión parte de una lectura que cuesta: no se repite sola.
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  if (isPending) {
    return (
      <div className="space-y-3" role="status" aria-label="Armando la revisión">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>No se pudo armar la revisión</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{error.message}</p>
          <Button type="button" variant="outline" onClick={onOtherFile}>
            Elegir otro archivo
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <_StatementReviewBody
      review={data}
      bankAccountId={bankAccountId}
      uploadKey={uploadKey}
      fileName={fileName}
    />
  );
}
