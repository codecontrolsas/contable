'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import moment from 'moment';
import { toast } from 'sonner';

import { getAccountsForBankMovement } from '../../bank-movements/actions.server';
import { usePermissions } from '@/shared/hooks/usePermissions';
import { applyStatement } from '../actions.server';
import type { AppliedStatement } from '../apply.server';
import {
  buildApplyInput,
  defaultRowEdits,
  incompleteRows,
  summarizeApply,
  type RowEdit,
} from '../lib/build-apply-input';
import type { StatementReview } from '../review.server';
import { _ApplyBar } from './_ApplyBar';
import { _BalanceCheckAlert } from './_BalanceCheckAlert';
import { _StatementApplied } from './_StatementApplied';
import { _StatementRow } from './_StatementRow';

interface Props {
  review: StatementReview;
  bankAccountId: string;
  uploadKey: string;
  fileName: string;
}

const formatPeriod = (value: string | null) => (value ? moment(value).format('DD/MM/YYYY') : '—');

/** Encabezado, control de saldo, renglones y barra de aplicar; al aplicar, muestra lo hecho. */
export function _StatementReviewBody({ review, bankAccountId, uploadKey, fileName }: Props) {
  const { hasPermission } = usePermissions();
  const [edits, setEdits] = useState<Record<string, RowEdit>>(() => defaultRowEdits(review));
  const [applied, setApplied] = useState<AppliedStatement | null>(null);
  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts-for-bank-movement'],
    queryFn: getAccountsForBankMovement,
  });

  const apply = useMutation({
    mutationFn: async (balanceConfirmed: boolean) => {
      const result = await applyStatement(
        buildApplyInput({ review, edits, bankAccountId, uploadKey, fileName, balanceConfirmed })
      );
      if (!result.ok) throw new Error(result.error);
      return result.data;
    },
    onSuccess: setApplied,
    onError: (error) => toast.error(error.message),
  });

  if (applied) return <_StatementApplied bankAccountId={bankAccountId} result={applied} />;

  const { header } = review.statement;
  const summary = summarizeApply(buildApplyInput({ review, edits, bankAccountId, uploadKey, fileName, balanceConfirmed: false }).rows);
  const change = (key: string, patch: Partial<RowEdit>) =>
    setEdits((current) => ({ ...current, [key]: { ...current[key], ...patch } }));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{header.bankName ?? 'Resumen bancario'}</h2>
        <p className="text-sm text-muted-foreground">
          Período {formatPeriod(header.periodFrom)} al {formatPeriod(header.periodTo)} · {review.rows.length} renglones ·{' '}
          {fileName}
        </p>
      </div>

      <_BalanceCheckAlert balance={review.balance} rows={review.statement.rows} accountMismatch={review.accountMismatch} />

      <div className="space-y-2">
        {review.rows.map((row) => (
          <_StatementRow
            key={row.key}
            row={row}
            edit={edits[row.key]}
            options={review.ambiguousOptions[row.key] ?? []}
            accounts={accounts}
            onChange={(patch) => change(row.key, patch)}
          />
        ))}
      </div>

      <_ApplyBar
        reconciled={summary.reconciled}
        created={summary.created}
        mismatchDifference={review.balance.status === 'MISMATCH' ? (review.balance.difference ?? 0) : null}
        incomplete={incompleteRows(review, edits).length}
        applying={apply.isPending}
        canApply={hasPermission('commercial.treasury.bank-accounts', 'update')}
        onApply={(balanceConfirmed) => apply.mutate(balanceConfirmed)}
      />
    </div>
  );
}
