'use client';

import { useReducer, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';

import type { OfferedAlternative } from '@/modules/commercial/shared/document-reading/types';
import { documentFileError, withDocumentType } from '@/shared/lib/document-ai/limits';

import { readStatementPageAction, startStatementReading } from '../actions.server';
import { INITIAL_READING, readingReducer } from '../reading-state';

interface PageRequest {
  run: number;
  uploadKey: string;
  total: number;
  /** Hoja a leer, desde 1. */
  page: number;
  alternative?: OfferedAlternative;
}

const READ_FAILED = 'No se pudo leer la hoja. Probá de nuevo.';

/** Sube el resumen y lo lee hoja por hoja, de a una y en orden; si una falla, frena y conserva las leídas. */
export function useStatementReading(bankAccountId: string) {
  const [state, dispatch] = useReducer(readingReducer, INITIAL_READING);
  const [fileName, setFileName] = useState('');
  // Cada archivo es una "corrida": un resultado tardío de otra corrida no avanza la lectura actual.
  const run = useRef(0);

  const readPage = useMutation({
    mutationFn: (request: PageRequest) =>
      readStatementPageAction({
        bankAccountId,
        uploadKey: request.uploadKey,
        pageIndex: request.page - 1,
        totalPages: request.total,
        alternative: request.alternative?.id,
      }),
    onSuccess: (result, request) => {
      if (request.run !== run.current) return;
      if (!result.ok) {
        dispatch({ type: 'PAGE_FAILED', error: result.error, offered: result.alternative });
        return;
      }
      dispatch({ type: 'PAGE_READ', page: result.data });
      if (request.page < request.total) readPage.mutate({ ...request, page: request.page + 1 });
    },
    onError: (_error, request) => {
      if (request.run === run.current) dispatch({ type: 'PAGE_FAILED', error: READ_FAILED, offered: null });
    },
  });

  const upload = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.set('bankAccountId', bankAccountId);
      formData.set('file', withDocumentType(file));
      return startStatementReading(formData);
    },
    onSuccess: (result, file) => {
      if (!result.ok) {
        toast.error(result.error);
        dispatch({ type: 'RESET' });
        return;
      }
      setFileName(result.data.fileName || file.name);
      dispatch({ type: 'UPLOADED', uploadKey: result.data.uploadKey, total: result.data.pages });
      readPage.mutate({ run: run.current, uploadKey: result.data.uploadKey, total: result.data.pages, page: 1 });
    },
    onError: () => {
      toast.error('No se pudo subir el resumen');
      dispatch({ type: 'RESET' });
    },
  });

  const start = (file: File) => {
    const error = documentFileError(file);
    if (error) {
      toast.error(error);
      return;
    }
    run.current += 1;
    dispatch({ type: 'UPLOADING' });
    upload.mutate(file);
  };

  const continueWith = (alternative?: OfferedAlternative) => {
    if (state.status !== 'failed') return;
    const { uploadKey, total, page } = state;
    readPage.mutate({ run: run.current, uploadKey, total, page, alternative: alternative ?? state.alternative });
  };

  return {
    state,
    fileName,
    start,
    retry: () => {
      dispatch({ type: 'RETRY' });
      continueWith();
    },
    /** Solo desde el botón que confirma la autorización: vale para las hojas que faltan. */
    authorize: (alternative: OfferedAlternative) => {
      dispatch({ type: 'AUTHORIZE', alternative });
      continueWith(alternative);
    },
    reset: () => {
      run.current += 1;
      dispatch({ type: 'RESET' });
    },
  };
}
