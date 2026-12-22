'use client';

import { useState } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button } from '@/shared/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import type { InvoiceFormInput } from '../../shared/validators';

interface ApplyProductToLinesProps {
  form: UseFormReturn<InvoiceFormInput>;
  products: { id: string; code: string; name: string }[];
  onApply: (productId: string) => void;
}

/** Elige un producto para todas las líneas leídas que no lo tienen (la factura de venta lo exige). */
export function _ApplyProductToLines({ form, products, onApply }: ApplyProductToLinesProps) {
  const [productId, setProductId] = useState('');
  const lines = useWatch({ control: form.control, name: 'lines' });
  const count = (lines ?? []).filter((line) => !line?.productId).length;
  if (count === 0) return null;

  return (
    <div
      className="mb-4 flex flex-col gap-2 rounded-md border border-dashed p-3 sm:flex-row sm:items-center"
      data-testid="apply-product-to-lines"
    >
      <Select value={productId} onValueChange={setProductId}>
        <SelectTrigger className="w-full sm:max-w-sm">
          <SelectValue placeholder="Seleccionar producto" />
        </SelectTrigger>
        <SelectContent>
          {products.map((product) => (
            <SelectItem key={product.id} value={product.id}>
              {product.code} - {product.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={!productId}
        onClick={() => {
          onApply(productId);
          setProductId('');
        }}
      >
        {count === 1 ? 'Aplicar a la línea sin producto' : `Aplicar a las ${count} líneas sin producto`}
      </Button>
    </div>
  );
}
