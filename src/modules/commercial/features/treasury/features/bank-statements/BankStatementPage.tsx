import Link from 'next/link';
import { notFound } from 'next/navigation';

import { DocumentFromFileButton } from '@/modules/commercial/shared/components/document-reading/DocumentFromFileButton';
import { BackButton } from '@/shared/components/common/BackButton';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getActiveCompanyId } from '@/shared/lib/company';
import { getCompanyDocumentAiConfig } from '@/shared/lib/document-ai';
import { DOCUMENT_AI_PROVIDER_LABELS } from '@/shared/lib/document-ai/models';

import { getBankAccountById } from '../bank-accounts/actions.server';
import { _StatementScreen } from './components/_StatementScreen';

interface Props {
  bankAccountId: string;
}

/** Cargar el resumen bancario de una cuenta desde un archivo. */
export async function BankStatementPage({ bankAccountId }: Props) {
  const companyId = await getActiveCompanyId();
  const [bankAccount, config] = await Promise.all([
    getBankAccountById(bankAccountId),
    companyId ? getCompanyDocumentAiConfig(companyId) : null,
  ]);
  if (!bankAccount) notFound();

  // Al cliente va solo el nombre del proveedor, nunca la configuración ni la clave.
  const providerLabel = config ? DOCUMENT_AI_PROVIDER_LABELS[config.provider] : null;
  const accountUrl = `/dashboard/commercial/treasury/bank-accounts/${bankAccountId}`;

  return (
    <PermissionGuard module="commercial.treasury.bank-accounts" action="create" redirect>
      <div className="space-y-6">
        <div>
          <BackButton label="Volver" size="sm" />
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            Cargar resumen — {bankAccount.bankName} {bankAccount.accountNumber}
          </h1>
          <p className="text-muted-foreground">Subí el resumen y revisá los renglones antes de aplicarlo.</p>
        </div>

        {providerLabel ? (
          <_StatementScreen bankAccountId={bankAccountId} providerLabel={providerLabel} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Para leer el resumen hace falta configurar la lectura con IA de la empresa.
            </p>
            <DocumentFromFileButton href={accountUrl} configured={false} label="Cargar resumen" />
            <Link href={accountUrl} className="block text-sm text-primary underline-offset-4 hover:underline">
              Volver a la cuenta
            </Link>
          </div>
        )}
      </div>
    </PermissionGuard>
  );
}
