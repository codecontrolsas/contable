import type { Metadata } from 'next';
import { DocumentAiSettings } from '@/modules/companies/features/document-ai';

export const metadata: Metadata = { title: 'Lectura con IA' };

export default function DocumentAiPage() {
  return <DocumentAiSettings />;
}
