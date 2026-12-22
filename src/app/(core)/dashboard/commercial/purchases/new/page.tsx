import { CreatePurchaseInvoice } from '@/modules/commercial/features/purchases/features/invoices/create';

interface NewPurchaseInvoicePageProps {
  searchParams: Promise<{ origen?: string | string[] }>;
}

export default async function NewPurchaseInvoicePage({ searchParams }: NewPurchaseInvoicePageProps) {
  const { origen } = await searchParams;
  return <CreatePurchaseInvoice fromFile={origen === 'archivo'} />;
}
