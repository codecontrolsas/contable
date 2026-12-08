import type { Metadata } from 'next';
import { CreateQuote } from '@/modules/commercial/features/quotes/create';

export const metadata: Metadata = { title: 'Nuevo Presupuesto' };

interface Props {
  searchParams: Promise<{ customerId?: string }>;
}

export default async function NewQuotePage({ searchParams }: Props) {
  const { customerId } = await searchParams;
  return <CreateQuote customerId={customerId} />;
}
