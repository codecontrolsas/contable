'use client';

import { useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Card } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';

interface ExchangeRateCardProps {
  currency: string;
  /** Todavía no se cargó: sin él no se muestran las líneas ni se puede guardar. */
  isRequired: boolean;
  onApply: (exchangeRate: number) => void;
}

/** Pide el tipo de cambio de una factura en moneda extranjera que no lo trae impreso. */
export function _ExchangeRateCard({ currency, isRequired, onApply }: ExchangeRateCardProps) {
  const [value, setValue] = useState('');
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
        La factura está en {currency} y no pudimos leer el tipo de cambio. Los importes se
        convierten a pesos con el que ingreses.
        {!isRequired && ' Si lo cambiás, las líneas y percepciones se vuelven a cargar.'}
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
        {error && (
          <p id="exchange-rate-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}
