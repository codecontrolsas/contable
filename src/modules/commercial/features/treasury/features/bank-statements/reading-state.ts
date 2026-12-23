import type { OfferedAlternative } from '@/modules/commercial/shared/document-reading/types';
import type { ReadStatementPage } from '@/shared/lib/document-ai';

/** Lectura del resumen hoja por hoja. `page` es la hoja en curso (desde 1). */
export type ReadingState =
  | { status: 'idle' }
  | { status: 'uploading' }
  | {
      status: 'reading';
      uploadKey: string;
      total: number;
      page: number;
      pages: ReadStatementPage[];
      /** Autorizada por el usuario: vale para las hojas que faltan de este resumen. */
      alternative?: OfferedAlternative;
    }
  | {
      status: 'failed';
      uploadKey: string;
      total: number;
      page: number;
      pages: ReadStatementPage[];
      error: string;
      offered: OfferedAlternative | null;
      alternative?: OfferedAlternative;
    }
  | { status: 'done'; uploadKey: string; pages: ReadStatementPage[] };

export type ReadingEvent =
  | { type: 'UPLOADING' }
  | { type: 'UPLOADED'; uploadKey: string; total: number }
  | { type: 'PAGE_READ'; page: ReadStatementPage }
  | { type: 'PAGE_FAILED'; error: string; offered: OfferedAlternative | null }
  | { type: 'RETRY' }
  | { type: 'AUTHORIZE'; alternative: OfferedAlternative }
  | { type: 'RESET' };

export const INITIAL_READING: ReadingState = { status: 'idle' };

/** Vuelve a leer la hoja que falló, con la alternativa autorizada si la hay. */
function resume(state: Extract<ReadingState, { status: 'failed' }>, alternative?: OfferedAlternative): ReadingState {
  const { uploadKey, total, page, pages } = state;
  return alternative
    ? { status: 'reading', uploadKey, total, page, pages, alternative }
    : { status: 'reading', uploadKey, total, page, pages };
}

export function readingReducer(state: ReadingState, event: ReadingEvent): ReadingState {
  switch (event.type) {
    case 'RESET':
      return INITIAL_READING;
    case 'UPLOADING':
      return { status: 'uploading' };
    case 'UPLOADED':
      return state.status === 'uploading'
        ? { status: 'reading', uploadKey: event.uploadKey, total: event.total, page: 1, pages: [] }
        : state;
    case 'PAGE_READ': {
      if (state.status !== 'reading') return state;
      const pages = [...state.pages, event.page];
      if (state.page >= state.total) return { status: 'done', uploadKey: state.uploadKey, pages };
      return { ...state, page: state.page + 1, pages };
    }
    case 'PAGE_FAILED':
      if (state.status !== 'reading') return state;
      return { ...state, status: 'failed', error: event.error, offered: event.offered };
    case 'RETRY':
      return state.status === 'failed' ? resume(state, state.alternative) : state;
    case 'AUTHORIZE':
      return state.status === 'failed' ? resume(state, event.alternative) : state;
    default:
      return state;
  }
}
