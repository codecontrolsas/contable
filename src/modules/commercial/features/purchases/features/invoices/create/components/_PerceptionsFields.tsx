'use client';

import { useFieldArray, type UseFormReturn } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { IIBB_JURISDICTIONS } from '@/modules/commercial/shared/iibb-jurisdictions';
import { perceptionAmount } from '../../shared/form-amounts';
import { PERCEPTION_TYPE_LABELS, type PurchaseInvoiceFormInput } from '../../shared/validators';
import { _OptionSelect } from '@/modules/commercial/shared/components/document-reading/_OptionSelect';
import { _ReviewHint } from '@/modules/commercial/shared/components/document-reading/_ReviewHint';

const NUMERIC_FIELDS = [
  { name: 'rate', label: 'Alícuota % *', step: '0.001' },
  { name: 'baseAmount', label: 'Base imponible *', step: '0.01' },
  { name: 'amount', label: 'Importe *', step: '0.01' },
] as const;

const PERCEPTION_TYPES = Object.entries(PERCEPTION_TYPE_LABELS);

/** Las 24 jurisdicciones; una guardada con otro nombre se suma para que se siga viendo. */
const jurisdictionOptions = (saved = ''): [string, string][] => {
  const known = !saved || IIBB_JURISDICTIONS.includes(saved);
  return (known ? IIBB_JURISDICTIONS : [saved, ...IIBB_JURISDICTIONS]).map((name) => [name, name]);
};

interface PerceptionsFieldsProps {
  form: UseFormReturn<PurchaseInvoiceFormInput>;
  /** Percepciones leídas de un archivo que conviene revisar. */
  isMarked?: boolean;
}

export function _PerceptionsFields({ form, isMarked = false }: PerceptionsFieldsProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'perceptions' });
  // El campo aparece solo si la factura ya traía tributos sin detalle, y no se va al vaciarlo.
  const hasUntypedTaxes = Boolean(form.formState.defaultValues?.untypedTaxes);

  const recalculateAmount = (index: number) => {
    const { rate, baseAmount } = form.getValues(`perceptions.${index}`);
    const amount = perceptionAmount(rate, baseAmount);
    if (amount === null) return;
    form.setValue(`perceptions.${index}.amount`, amount, {
      shouldValidate: form.formState.isSubmitted,
    });
  };

  return (
    <Card className="p-6" data-review-scope="perceptions">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">Percepciones</h3>
          <_ReviewHint show={isMarked} />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => append({ type: 'IIBB', jurisdiction: '', rate: '', baseAmount: '', amount: '' })}
        >
          <Plus className="mr-2 h-4 w-4" />
          Agregar percepción
        </Button>
      </div>

      {fields.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Si la factura trae percepciones de IVA, Ingresos Brutos o municipales, agregalas acá.
        </p>
      )}

      <div className="space-y-4">
        {fields.map((item, index) => {
          const type = form.watch(`perceptions.${index}.type`);
          return (
            <Card key={item.id} className="p-4">
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-medium">Percepción {index + 1}</h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Quitar percepción ${index + 1}`}
                  onClick={() => remove(index)}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>

              <div className="grid grid-cols-1 items-start @md:grid-cols-2 @3xl:grid-cols-5 gap-4">
                <FormField
                  control={form.control}
                  name={`perceptions.${index}.type`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tipo *</FormLabel>
                      <_OptionSelect
                        value={field.value}
                        options={PERCEPTION_TYPES}
                        onChange={(value) => {
                          field.onChange(value);
                          form.setValue(`perceptions.${index}.jurisdiction`, '');
                        }}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {type !== 'IVA' && (
                  <FormField
                    key={type}
                    control={form.control}
                    name={`perceptions.${index}.jurisdiction`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Jurisdicción</FormLabel>
                        {type === 'IIBB' ? (
                          <_OptionSelect
                            value={field.value ?? ''}
                            options={jurisdictionOptions(field.value)}
                            onChange={field.onChange}
                          />
                        ) : (
                          <FormControl>
                            <Input {...field} value={field.value ?? ''} placeholder="Municipio" />
                          </FormControl>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {NUMERIC_FIELDS.map(({ name, label, step }) => (
                  <FormField
                    key={name}
                    control={form.control}
                    name={`perceptions.${index}.${name}`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{label}</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type="number"
                            step={step}
                            min="0"
                            placeholder="0.00"
                            onChange={(e) => {
                              field.onChange(e);
                              if (name !== 'amount') recalculateAmount(index);
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      {hasUntypedTaxes && (
        <FormField
          control={form.control}
          name="untypedTaxes"
          render={({ field }) => (
            <FormItem className="mt-4 sm:max-w-xs">
              <FormLabel>Otros tributos</FormLabel>
              <FormControl>
                <Input {...field} value={field.value ?? ''} type="number" step="0.01" min="0" />
              </FormControl>
              <p className="text-sm text-muted-foreground">
                Importe cargado sin detallar a qué percepción corresponde.
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
      )}
    </Card>
  );
}
