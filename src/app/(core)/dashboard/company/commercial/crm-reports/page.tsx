import type { Metadata } from 'next';

import { CrmReports } from '@/modules/commercial';

export const metadata: Metadata = {
  title: 'Reportes Comerciales',
};

export default function Page() {
  return <CrmReports />;
}
