import { describe, expect, it } from 'vitest';
import type { ReadStatementPage } from '@/shared/lib/document-ai';

import { readingReducer, type ReadingState } from './reading-state';

const page = (n: number): ReadStatementPage => ({
  page: n,
  header: {
    bankName: null,
    accountNumber: null,
    cbu: null,
    periodFrom: null,
    periodTo: null,
    openingBalance: null,
    closingBalance: null,
  },
  rows: [],
});

const ALT = { id: 'anthropic' as const, label: 'Claude' };
const reading = (overrides: Partial<Extract<ReadingState, { status: 'reading' }>> = {}): ReadingState => ({
  status: 'reading',
  uploadKey: 'k',
  total: 3,
  page: 1,
  pages: [],
  ...overrides,
});

describe('readingReducer', () => {
  it('subido arranca en la hoja 1', () => {
    const state = readingReducer({ status: 'uploading' }, { type: 'UPLOADED', uploadKey: 'k', total: 3 });
    expect(state).toEqual({ status: 'reading', uploadKey: 'k', total: 3, page: 1, pages: [] });
  });

  it('hoja leída avanza; la última termina', () => {
    const second = readingReducer(reading(), { type: 'PAGE_READ', page: page(1) });
    expect(second).toMatchObject({ status: 'reading', page: 2, pages: [page(1)] });
    const done = readingReducer(reading({ page: 3, pages: [page(1), page(2)] }), { type: 'PAGE_READ', page: page(3) });
    expect(done).toEqual({ status: 'done', uploadKey: 'k', pages: [page(1), page(2), page(3)] });
  });

  it('hoja fallida conserva las leídas y permite reintentar esa', () => {
    const failed = readingReducer(reading({ page: 2, pages: [page(1)] }), {
      type: 'PAGE_FAILED',
      error: 'No se pudo leer',
      offered: ALT,
    });
    expect(failed).toMatchObject({ status: 'failed', page: 2, pages: [page(1)], error: 'No se pudo leer', offered: ALT });
    const retry = readingReducer(failed, { type: 'RETRY' });
    expect(retry).toEqual({ status: 'reading', uploadKey: 'k', total: 3, page: 2, pages: [page(1)] });
  });

  it('autorizar guarda la alternativa para las hojas siguientes', () => {
    const failed = readingReducer(reading({ page: 2, pages: [page(1)] }), {
      type: 'PAGE_FAILED',
      error: 'x',
      offered: ALT,
    });
    const authorized = readingReducer(failed, { type: 'AUTHORIZE', alternative: ALT });
    expect(authorized).toMatchObject({ status: 'reading', page: 2, alternative: ALT });
    const next = readingReducer(authorized, { type: 'PAGE_READ', page: page(2) });
    expect(next).toMatchObject({ status: 'reading', page: 3, alternative: ALT });
    // Si la hoja siguiente vuelve a fallar y se reintenta, la autorización sigue vigente.
    const failedAgain = readingReducer(next, { type: 'PAGE_FAILED', error: 'y', offered: null });
    expect(readingReducer(failedAgain, { type: 'RETRY' })).toMatchObject({ alternative: ALT });
  });

  it('reset vuelve a idle', () => {
    expect(readingReducer(reading({ alternative: ALT }), { type: 'RESET' })).toEqual({ status: 'idle' });
  });

  it('eventos fuera de lugar no cambian el estado', () => {
    const idle = { status: 'idle' } as const;
    expect(readingReducer(idle, { type: 'PAGE_READ', page: page(1) })).toBe(idle);
    expect(readingReducer(idle, { type: 'RETRY' })).toBe(idle);
  });
});
