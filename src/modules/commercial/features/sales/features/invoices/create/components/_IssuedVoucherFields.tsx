'use client';

import type { UseFormReturn } from 'react-hook-form';
import { DateInput } from '@/shared/components/common/_DateInput';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';
import type { SaleReviewKey } from '../../shared/sale-reading-review';
import type { InvoiceFormInput } from '../../shared/validators';

interface PointOfSaleOption {
  id: string;
  number: number;
  name: string;
}

interface IssuedVoucherFieldsProps {
  form: UseFormReturn<InvoiceFormInput>;
  pointsOfSale: PointOfSaleOption[];
  isMarked: (key: SaleReviewKey) => boolean;
}

const posLabel = (pos: PointOfSaleOption) => `${pos.number.toString().padStart(4, '0')} - ${pos.name}`;

/** Punto de venta, número, CAE y vencimiento de una factura ya emitida. */
export function _IssuedVoucherFields({ form, pointsOfSale, isMarked }: IssuedVoucherFieldsProps) {
  return (
    <>
      <FormField
        control={form.control}
        name="pointOfSaleId"
        render={({ field }) => (
          <FormItem data-review-scope="pointOfSaleId">
            <FormLabel>Punto de Venta</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar punto de venta" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {pointsOfSale.map((pos) => (
                  <SelectItem key={pos.id} value={pos.id}>
                    {posLabel(pos)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <_ReviewHint show={isMarked('pointOfSaleId')} />
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="issuedNumber"
        render={({ field }) => (
          <FormItem data-review-scope="number">
            <FormLabel>Número</FormLabel>
            <FormControl>
              <Input
                {...field}
                value={field.value ?? ''}
                inputMode="numeric"
                placeholder="00000123"
                maxLength={8}
                className="font-mono"
              />
            </FormControl>
            <_ReviewHint show={isMarked('number')} />
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="cae"
        render={({ field }) => (
          <FormItem data-review-scope="cae">
            <FormLabel>CAE</FormLabel>
            <FormControl>
              <Input
                {...field}
                value={field.value ?? ''}
                inputMode="numeric"
                placeholder="14 dígitos"
                maxLength={14}
                className="font-mono"
              />
            </FormControl>
            <_ReviewHint show={isMarked('cae')} />
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="caeExpiryDate"
        render={({ field }) => (
          <FormItem data-review-scope="cae">
            <FormLabel>Vencimiento del CAE</FormLabel>
            <FormControl>
              <DateInput ref={field.ref} value={field.value} onChange={field.onChange} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
