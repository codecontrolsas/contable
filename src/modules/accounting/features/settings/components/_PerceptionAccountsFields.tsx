'use client';

import type { UseFormReturn } from 'react-hook-form';

import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';

import type { CommercialIntegrationValues, IntegrationAccountField } from '../integration-schema';

const PERCEPTION_FIELDS: Array<{
  name: IntegrationAccountField;
  label: string;
  accountType: 'ASSET' | 'LIABILITY';
  hint: string;
}> = [
  {
    name: 'perceptionIvaCollectedAccountId',
    label: 'Perc. IVA Percibida',
    accountType: 'LIABILITY',
    hint: 'Percepciones de IVA cobradas en facturas de venta (Haber)',
  },
  {
    name: 'perceptionIibbCollectedAccountId',
    label: 'Perc. IIBB Percibida',
    accountType: 'LIABILITY',
    hint: 'Percepciones de IIBB cobradas en facturas de venta (Haber)',
  },
  {
    name: 'perceptionIvaSufferedAccountId',
    label: 'Perc. IVA Sufrida',
    accountType: 'ASSET',
    hint: 'Percepciones de IVA en facturas de compra (Debe). Sin esta cuenta no se confirman',
  },
  {
    name: 'perceptionIibbSufferedAccountId',
    label: 'Perc. IIBB Sufrida',
    accountType: 'ASSET',
    hint: 'Percepciones de IIBB en facturas de compra (Debe). Sin esta cuenta no se confirman',
  },
];

interface PerceptionAccountsFieldsProps {
  form: UseFormReturn<CommercialIntegrationValues>;
  accounts: Array<{ id: string; code: string; name: string; type: string }>;
  disabled: boolean;
}

export function _PerceptionAccountsFields({ form, accounts, disabled }: PerceptionAccountsFieldsProps) {
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-medium text-muted-foreground">Percepciones</h3>
      <p className="text-xs text-muted-foreground">
        Las percibidas (Pasivo) son las que la empresa cobra en sus ventas; las sufridas (Activo),
        las que le cobran sus proveedores en las compras
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {PERCEPTION_FIELDS.map((field) => (
          <div key={field.name} className="space-y-2">
            <Label htmlFor={field.name}>{field.label}</Label>
            <Select
              value={form.watch(field.name) || undefined}
              onValueChange={(value) =>
                form.setValue(field.name, value === '__clear__' ? null : value)
              }
              disabled={disabled}
            >
              <SelectTrigger id={field.name}>
                <SelectValue placeholder="Seleccionar cuenta..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__clear__">Sin asignar</SelectItem>
                {accounts
                  .filter((acc) => acc.type === field.accountType)
                  .map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.code} - {account.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{field.hint}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
