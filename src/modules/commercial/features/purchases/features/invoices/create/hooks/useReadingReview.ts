'use client';

import { useEffect, useMemo, useState, type FocusEvent } from 'react';
import type { FieldArrayWithId, UseFieldArrayReplace, UseFormReturn } from 'react-hook-form';
import type { SupplierSelectItem } from '../../list/actions.server';
import { mergeExchangeNote } from '../../shared/reading-form';
import {
  headerMarks,
  lineMarks,
  marksAfterConversion,
  pendingReviewLabels,
  reviewKeyOf,
  type ReviewKey,
} from '../../shared/reading-review';
import type { PurchaseInvoiceFormInput } from '../../shared/validators';
import type { PurchaseInvoiceReading } from '../reading.types';

type LineRows = FieldArrayWithId<PurchaseInvoiceFormInput, 'lines'>[];

interface UseReadingReviewParams {
  form: UseFormReturn<PurchaseInvoiceFormInput>;
  initialReading: PurchaseInvoiceReading | undefined;
  rows: LineRows;
  replaceLines: UseFieldArrayReplace<PurchaseInvoiceFormInput, 'lines'>;
}

/** Lectura que acompaña al formulario y marcas "Revisá este dato" que quedan sin tocar. */
export function useReadingReview({
  form,
  initialReading,
  rows,
  replaceLines,
}: UseReadingReviewParams) {
  const rowIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const [reading, setReading] = useState(initialReading);
  const [marks, setMarks] = useState<ReadonlySet<ReviewKey>>(
    () =>
      new Set([
        ...headerMarks(initialReading?.review ?? []),
        ...lineMarks(initialReading?.lineReview ?? [], rowIds),
      ])
  );
  // Filas que salieron del archivo; no las agregadas a mano ni las de una orden de compra.
  const [readRowIds, setReadRowIds] = useState<ReadonlySet<string>>(
    () => new Set(initialReading?.values ? rowIds : [])
  );
  // Al reemplazar las líneas, los ids de las filas nuevas recién se conocen en el render siguiente.
  const [replaced, setReplaced] = useState<{ rows: LineRows; lineReview: number[] } | null>(null);
  if (replaced && replaced.rows !== rows) {
    setReplaced(null);
    setReadRowIds(new Set(rowIds));
    setMarks((current) => new Set([...current, ...lineMarks(replaced.lineReview, rowIds)]));
  }

  const touch = (key: ReviewKey | null) => {
    if (!key) return;
    setMarks((current) =>
      current.has(key) ? new Set([...current].filter((mark) => mark !== key)) : current
    );
  };

  // Solo los cambios del usuario: los que hace el propio formulario llegan sin `type`.
  useEffect(() => {
    const subscription = form.watch((_values, { name, type }) => {
      if (name && type === 'change') touch(reviewKeyOf(name, rowIds));
    });
    return () => subscription.unsubscribe();
  }, [form, rowIds]);

  /** Para el `onBlur` del formulario: al salir de un sector marcado con `data-review-scope`. */
  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const scope = event.target.closest<HTMLElement>('[data-review-scope]');
    if (!scope || scope.contains(event.relatedTarget)) return;
    touch(scope.dataset.reviewScope as ReviewKey);
  };

  const loadLines = (source: PurchaseInvoiceReading) => {
    const isTypeC = form.getValues('voucherType')?.endsWith('_C');
    const lines = source.values?.lines ?? [];
    replaceLines(isTypeC ? lines.map((line) => ({ ...line, vatRate: '0' })) : lines);
    setReplaced({ rows, lineReview: source.lineReview });
  };

  /**
   * Carga líneas, percepciones y total en pesos; la cabecera ya corregida no se toca. Si había una
   * orden de compra se desvincula: las líneas dejan de ser las suyas.
   */
  const applyExchangeRate = (exchangeRate: number, suppliers: SupplierSelectItem[]) => {
    if (!reading) return;
    const next = reading.convert(exchangeRate, suppliers);
    setReading(next);
    setMarks((current) => new Set(marksAfterConversion(current, reading.review, next.review)));
    form.setValue('purchaseOrderId', '');
    loadLines(next);
    form.setValue('perceptions', next.values?.perceptions ?? []);
    form.setValue('printedTotal', next.values?.printedTotal);
    form.setValue(
      'notes',
      mergeExchangeNote(form.getValues('notes'), reading.values?.notes, next.values?.notes)
    );
  };

  return {
    reading,
    isMarked: (key: ReviewKey) => marks.has(key),
    isReadRow: (rowId: string) => readRowIds.has(rowId),
    touch,
    handleBlur,
    applyExchangeRate,
    /** Líneas leídas (o ninguna): al desvincular una orden de compra. */
    restoreLines: () => (reading ? loadLines(reading) : replaceLines([])),
    pendingLabels: pendingReviewLabels(marks, rowIds, reading?.needsExchangeRate ?? false),
  };
}
