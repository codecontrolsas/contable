import type { Metadata } from 'next';

import { FollowupPage } from '@/modules/commercial';

export const metadata: Metadata = {
  title: 'Seguimiento',
};

export default function Page() {
  return <FollowupPage />;
}
