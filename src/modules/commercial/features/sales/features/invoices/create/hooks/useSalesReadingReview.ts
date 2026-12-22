'use client';

import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { flushSync } from 'react-dom';
import type { FieldArrayWithId, UseFormReturn } from 'react-hook-form';
import { lineValuesFromProduct } from '../../shared/issued-invoice';
import type { SaleProductItem, SaleReadingResult } from '../../shared/sale-from-reading';
import type { SaleCatalogFields } from '../../shared/sale-product-fill';
import {
  headerMarks,
  lineMarks,
  pendingReviewLabels,
  reviewKeyOf,
  type SaleReviewKey,
} from '../../shared/sale-reading-review';
import type { CustomerSelectItem } from '../../shared/types';
import type { InvoiceFormInput } from '../../shared/validators';

type LineRows = FieldArrayWithId<InvoiceFormInput, 'lines'>[];
type LineProduct = Pick<SaleProductItem, 'id' | 'name' | 'salePrice' | 'vatRate'>;

/** Campos del formulario que se revisan junto con otro dato marcado. */
const REVIEWED_WITH: Record<string, string> = {
  issuedNumber: 'number',
  caeExpiryDate: 'cae',
  exchangeRate: 'currency',
};

interface UseSalesReadingReviewParams {
  form: UseFormReturn<InvoiceFormInput>;
  reading: SaleReadingResult | undefined;
  rows: LineRows;
  customers: CustomerSelectItem[];
  products: LineProduct[];
}

/** Marcas "Revisá este dato" de una factura de venta leída, hasta que el usuario toca cada dato. */
export function useSalesReadingReview({
  form,
  reading,
  rows,
  customers: initialCustomers,
  products,
}: UseSalesReadingReviewParams) {
  const rowIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const [marks, setMarks] = useState<ReadonlySet<SaleReviewKey>>(
    () =>
      new Set([...headerMarks(reading?.review ?? []), ...lineMarks(reading?.lineReview ?? [], rowIds)])
  );
  // Filas que salieron del archivo; no las agregadas a mano.
  const [readRowIds] = useState<ReadonlySet<string>>(() => new Set(reading ? rowIds : []));
  // Por fila, lo que completó el catálogo. En una B la alícuota no se lee: es una propuesta.
  const catalogFilled = useRef(
    new Map<string, Partial<SaleCatalogFields>>(
      reading?.values.voucherType?.endsWith('_B')
        ? rows.map((row) => [row.id, { vatRate: row.vatRate }])
        : []
    )
  );
  const [createdCustomers, setCreatedCustomers] = useState<CustomerSelectItem[]>([]);

  const touch = (key: SaleReviewKey | null) => {
    if (!key) return;
    setMarks((current) =>
      current.has(key) ? new Set([...current].filter((mark) => mark !== key)) : current
    );
  };

  // Solo los cambios del usuario: los que hace el propio formulario llegan sin `type`.
  useEffect(() => {
    if (!reading) return;
    const subscription = form.watch((_values, { name, type }) => {
      if (name && type === 'change') touch(reviewKeyOf(REVIEWED_WITH[name] ?? name, rowIds));
    });
    return () => subscription.unsubscribe();
  }, [form, reading, rowIds]);

  /** Para el `onBlur` del formulario: al salir de un sector marcado con `data-review-scope`. */
  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const scope = event.target.closest<HTMLElement>('[data-review-scope]');
    if (!scope || scope.contains(event.relatedTarget)) return;
    touch(scope.dataset.reviewScope as SaleReviewKey);
  };

  /** Completa la línea con el producto: en una línea leída solo lo vacío o lo que puso el catálogo. */
  const applyProduct = (index: number, productId: string) => {
    const product = products.find((item) => item.id === productId);
    const rowId = rows[index]?.id;
    if (!product || !rowId) return;
    const filled = catalogFilled.current.get(rowId);
    const rate = parseFloat(form.getValues('exchangeRate') ?? '');
    const values = lineValuesFromProduct(form.getValues(`lines.${index}`), product, {
      isFromReading: readRowIds.has(rowId),
      filled,
      currency: form.getValues('currency'),
      exchangeRate: rate > 0 ? rate : null,
      isTypeC: form.getValues('voucherType')?.endsWith('_C') ?? false,
    });
    catalogFilled.current.set(rowId, { ...filled, ...values });
    const { description, unitPrice, vatRate } = values;
    if (description !== undefined) form.setValue(`lines.${index}.description`, description);
    if (unitPrice !== undefined) form.setValue(`lines.${index}.unitPrice`, unitPrice);
    if (vatRate !== undefined) form.setValue(`lines.${index}.vatRate`, vatRate);
  };

  const applyProductToEmptyLines = (productId: string) => {
    form.getValues('lines').forEach((line, index) => {
      if (line.productId) return;
      form.setValue(`lines.${index}.productId`, productId, {
        shouldValidate: form.formState.isSubmitted,
      });
      applyProduct(index, productId);
    });
  };

  const handleCustomerCreated = (customer: CustomerSelectItem) => {
    // La opción tiene que existir antes de elegirla: si no, el Select de Radix vacía el valor.
    flushSync(() => setCreatedCustomers((current) => [...current, customer]));
    form.setValue('customerId', customer.id, { shouldValidate: form.formState.isSubmitted });
    touch('customerId');
  };

  // El cliente "creado" puede ser uno que ya estaba (mismo CUIT): no se repite.
  const newCustomers = createdCustomers.filter(
    (customer) => !initialCustomers.some((item) => item.id === customer.id)
  );

  return {
    isMarked: (key: SaleReviewKey) => marks.has(key),
    touch,
    handleBlur,
    applyProduct,
    applyProductToEmptyLines,
    handleCustomerCreated,
    customers: newCustomers.length > 0 ? [...initialCustomers, ...newCustomers] : initialCustomers,
    pendingLabels: pendingReviewLabels(marks, rowIds, false),
  };
}
