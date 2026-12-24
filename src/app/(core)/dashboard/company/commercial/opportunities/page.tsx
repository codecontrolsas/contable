import type { Metadata } from 'next';

import { OpportunitiesBoard } from '@/modules/commercial';

export const metadata: Metadata = {
  title: 'Oportunidades',
};

export default function Page() {
  return <OpportunitiesBoard />;
}
