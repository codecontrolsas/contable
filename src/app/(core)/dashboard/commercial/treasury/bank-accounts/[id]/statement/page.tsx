import type { Metadata } from 'next';
import { BankStatementPage } from '@/modules/commercial/features/treasury/features/bank-statements';

export const metadata: Metadata = {
  title: 'Cargar resumen bancario',
  description: 'Cargar el resumen de una cuenta bancaria desde un archivo',
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function BankStatementRoute({ params }: Props) {
  const { id } = await params;
  return <BankStatementPage bankAccountId={id} />;
}
