'use client';

import { useCallback, useLayoutEffect, useRef, useState, type ComponentProps, type Ref } from 'react';
import moment from 'moment';

import { Input } from '@/shared/components/ui/input';

type NativeProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'ref'>;

export interface DateInputProps extends NativeProps {
  /** Fecha como Date, o como texto 'YYYY-MM-DD' (también acepta ISO completo). */
  value: Date | string | null | undefined;
  /**
   * `date`: la fecha elegida (12:00 local, o 00:00 UTC con `utc`), undefined si está vacía o incompleta.
   * `raw`: el texto 'YYYY-MM-DD' tal cual lo reporta el navegador ('' si está vacía o incompleta).
   */
  onChange: (date: Date | undefined, raw: string) => void;
  /** Interpretar y emitir la fecha en UTC (medianoche UTC) en lugar de 12:00 local. */
  utc?: boolean;
  ref?: Ref<HTMLInputElement>;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

export function toDateInputValue(value: Date | string | null | undefined, utc = false): string {
  if (!value) return '';
  if (typeof value === 'string') return ISO_DAY.test(value) ? value.slice(0, 10) : '';
  const m = utc ? moment.utc(value) : moment(value);
  return m.isValid() ? m.format('YYYY-MM-DD') : '';
}

export function parseDateInputValue(raw: string, utc = false): Date | undefined {
  if (!raw) return undefined;
  const m = utc ? moment.utc(raw, 'YYYY-MM-DD', true) : moment(raw, 'YYYY-MM-DD', true).hour(12);
  return m.isValid() ? m.toDate() : undefined;
}

/**
 * Input de fecha único de la app. Se puede tipear de corrido (dd → mm → aaaa).
 *
 * Un `<input type="date">` controlado no sirve: React reescribe el valor en cada tecla y Chrome
 * reinicia el segmento que se está editando, así que cada dígito pisa al anterior. Este input es
 * no controlado: React no lo toca mientras se escribe y sólo se sincroniza cuando el valor cambia
 * desde afuera (reset del formulario, filtros) y el input no tiene el foco.
 */
export function DateInput({ value, onChange, utc = false, ref, max = '9999-12-31', ...props }: DateInputProps) {
  const innerRef = useRef<HTMLInputElement | null>(null);
  const external = toDateInputValue(value, utc);
  // Valor inicial fijo: si defaultValue cambiara en cada render, React volvería a tocar el input
  const [initialValue] = useState(external);

  useLayoutEffect(() => {
    const node = innerRef.current;
    if (!node || node.ownerDocument.activeElement === node) return;
    if (node.value !== external) node.value = external;
  }, [external]);

  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref]
  );

  return (
    <Input
      {...props}
      ref={setRefs}
      type="date"
      max={max}
      defaultValue={initialValue}
      onChange={(event) => {
        const raw = event.target.value;
        onChange(parseDateInputValue(raw, utc), raw);
      }}
    />
  );
}
