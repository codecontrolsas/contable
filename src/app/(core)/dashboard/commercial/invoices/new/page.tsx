import { CreateInvoice } from '@/modules/commercial/features/sales/features/invoices/create';

interface Props {
  searchParams: Promise<{ fromQuote?: string; origen?: string | string[] }>;
}

export default async function NewInvoicePage({ searchParams }: Props) {
  const { fromQuote, origen } = await searchParams;
  return <CreateInvoice fromQuoteId={fromQuote} fromFile={origen === 'archivo'} />;
}
