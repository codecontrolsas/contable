import type { Metadata } from 'next';

import { LeadDetail } from '@/modules/commercial/features/leads';

export const metadata: Metadata = {
  title: 'Detalle de Lead',
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function LeadDetailPage({ params }: Props) {
  const { id } = await params;

  return <LeadDetail id={id} />;
}
