'use client';

import { useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import type { PurchaseInvoiceReading } from '../reading.types';

interface ExchangeRateCardProps {
  currency: string;
  /** El que se usó; null si falta: sin él no se muestran las líneas ni se puede guardar. */
  rate: PurchaseInvoiceReading['exchangeRate'];
  onApply: (exchangeRate: number) => void;
}

/** Tipo de cambio de una factura en moneda extranjera: lo pide si no se leyó y deja corregirlo. */
export function _ExchangeRateCard({ currency, rate: usedRate, onApply }: ExchangeRateCardProps) {
  const isRequired = usedRate === null;
  const [value, setValue] = useState(usedRate ? String(usedRate.value) : '');
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate <= 0) {
      setError('Ingresá un tipo de cambio mayor a 0');
      return;
    }
    setError(null);
    onApply(rate);
  };

  return (
    <Card className="gap-3 p-6">
      <h3 className="text-lg font-semibold">Tipo de cambio</h3>
      <p className="text-sm text-muted-foreground">
        La factura está en {currency}{' '}
        {isRequired
          ? 'y no pudimos leer el tipo de cambio. Los importes se convierten a pesos con el que ingreses.'
          : usedRate.isFromFile
            ? 'y convertimos los importes a pesos con el tipo de cambio leído del archivo. Revisalo antes de guardar.'
            : 'y convertimos los importes a pesos con el tipo de cambio que ingresaste.'}
        {!isRequired &&
          ' Si lo cambiás, se vuelven a cargar las líneas y percepciones leídas, sin orden de compra.'}
      </p>
      <div className="space-y-2">
        <Label htmlFor="exchange-rate">Pesos por unidad *</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="exchange-rate"
            type="number"
            step="any"
            min="0"
            placeholder="0.00"
            className="max-w-48"
            value={value}
            aria-invalid={error !== null}
            aria-describedby={error ? 'exchange-rate-error' : undefined}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              // Está dentro del formulario de la factura: Enter no debe guardarla.
              if (event.key !== 'Enter') return;
              event.preventDefault();
              apply();
            }}
          />
          <Button type="button" variant={isRequired ? 'default' : 'outline'} onClick={apply}>
            {isRequired ? 'Convertir a pesos' : 'Volver a convertir'}
          </Button>
        </div>
        {usedRate && !error && Number(value) !== usedRate.value && (
          <p className="text-sm text-muted-foreground">
            Tocá &quot;Volver a convertir&quot; para usar este tipo de cambio.
          </p>
        )}
        {error && (
          <p id="exchange-rate-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}
