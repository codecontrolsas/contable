'use client';

import moment from 'moment';

import { Checkbox } from '@/shared/components/ui/checkbox';
import { Label } from '@/shared/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/shared/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { cn } from '@/shared/lib/utils';
import { formatCurrency } from '@/shared/utils/formatters';

import { isRowLocked, type RowEdit } from '../lib/build-apply-input';
import { allowedDestinations, allowedMovementTypes } from '../lib/destination';
import { DESTINATION_LABELS, MOVEMENT_TYPE_LABELS } from '../lib/labels';
import type { AmbiguousOption, ReviewRow } from '../review.server';

export interface AccountOption {
  id: string;
  code: string;
  name: string;
}

interface Props {
  row: ReviewRow;
  edit: RowEdit;
  options: AmbiguousOption[];
  accounts: AccountOption[];
  onChange: (patch: Partial<RowEdit>) => void;
}

function statusText(row: ReviewRow): string {
  const { match } = row;
  switch (match.kind) {
    case 'ALREADY_RECORDED':
      return `Ya registrado: ${match.label}`;
    case 'ALREADY_IN_STATEMENT':
      return 'Ya cargado en otro resumen';
    case 'AMBIGUOUS':
      return `${match.movementIds.length} posibles: elegir`;
    case 'OWN_CHECK':
      return `Cheque propio N° ${row.checkNumber ?? ''}`.trim();
    case 'OWN_CHECK_NOT_FOUND':
      return `Cheque propio N° ${row.checkNumber ?? ''}: no está entre los entregados, se carga como débito`;
    default:
      return 'Nuevo';
  }
}

const PROBLEM_TEXTS = {
  DATE: 'No se pudo leer la fecha: cargalo a mano',
  AMOUNT: 'No se pudo leer el importe: cargalo a mano',
} as const;

const problemText = (row: ReviewRow) =>
  row.problems.length > 0 ? row.problems.map((problem) => PROBLEM_TEXTS[problem]).join(' · ') : null;

/** Un renglón del resumen: casilla, estado y, si se crea, tipo, destino y cuenta. */
export function _StatementRow({ row, edit, options, accounts, onChange }: Props) {
  const locked = isRowLocked(row);
  const problem = problemText(row);
  const creates = !locked && (row.match.kind === 'NEW' || row.match.kind === 'OWN_CHECK_NOT_FOUND');
  const amount = row.amount ?? 0;

  return (
    <div className={cn('space-y-2 rounded-md border p-3', locked && 'bg-muted/40 text-muted-foreground')}>
      <div className="flex items-start gap-3">
        {!locked && (
          <Checkbox
            checked={edit.checked}
            onCheckedChange={(checked) => onChange({ checked: checked === true })}
            aria-label={`Aplicar ${row.description}`}
            className="mt-1"
          />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="break-words font-medium">{row.description}</p>
            <p className={cn('font-semibold tabular-nums', amount < 0 ? 'text-red-600' : 'text-green-600')}>
              {row.amount === null ? '—' : formatCurrency(row.amount)}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {row.date ? moment(row.date).format('DD/MM/YYYY') : 'Sin fecha'}
            {row.reference ? ` · Ref. ${row.reference}` : ''}
          </p>
          <p className={cn('text-sm', problem ? 'text-destructive' : 'text-muted-foreground')}>
            {problem ?? statusText(row)}
          </p>
        </div>
      </div>

      {row.match.kind === 'AMBIGUOUS' && !locked && (
        <RadioGroup
          value={edit.chosenMovementId ?? ''}
          onValueChange={(movementId) => onChange({ chosenMovementId: movementId, checked: true })}
          className="ml-7 gap-2"
        >
          {options.map((option) => (
            <div key={option.movementId} className="flex items-center gap-2">
              <RadioGroupItem value={option.movementId} id={`${row.key}-${option.movementId}`} />
              <Label htmlFor={`${row.key}-${option.movementId}`} className="font-normal">
                {option.label} · {moment(option.date).format('DD/MM/YYYY')} · {formatCurrency(option.amount)}
              </Label>
            </div>
          ))}
        </RadioGroup>
      )}

      {creates && edit.checked && (
        <div className="ml-7 grid gap-2 sm:grid-cols-3">
          <Select value={edit.movementType} onValueChange={(v) => onChange({ movementType: v as RowEdit['movementType'] })}>
            <SelectTrigger aria-label="Tipo de movimiento">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {allowedMovementTypes(amount).map((type) => (
                <SelectItem key={type} value={type}>
                  {MOVEMENT_TYPE_LABELS[type] ?? type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={edit.destination} onValueChange={(v) => onChange({ destination: v as RowEdit['destination'] })}>
            <SelectTrigger aria-label="Destino">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {allowedDestinations(amount).map((destination) => (
                <SelectItem key={destination} value={destination}>
                  {DESTINATION_LABELS[destination]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {edit.destination === 'ACCOUNT' && (
            <Select value={edit.accountId ?? ''} onValueChange={(accountId) => onChange({ accountId })}>
              <SelectTrigger aria-label="Cuenta contable">
                <SelectValue placeholder="Cuenta contable" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.code} {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      )}
    </div>
  );
}
