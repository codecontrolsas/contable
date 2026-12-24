import type { Metadata } from 'next';

import { SequencesConfig } from '@/modules/commercial/features/sequences';

export const metadata: Metadata = {
  title: 'Secuencias de seguimiento',
};

export default function Page() {
  return <SequencesConfig />;
}
