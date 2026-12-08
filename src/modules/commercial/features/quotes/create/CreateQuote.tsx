import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { QuoteForm } from './components/_QuoteForm';
import {
  getActiveCustomersForQuote,
  getActiveLeadsForQuote,
  getActiveProductsForQuote,
} from './helpers.server';

interface Props {
  /** Cliente a precargar (viene de la ficha del cliente) */
  customerId?: string;
}

export async function CreateQuote({ customerId }: Props = {}) {
  const [customers, leads, products] = await Promise.all([
    getActiveCustomersForQuote(),
    getActiveLeadsForQuote(),
    getActiveProductsForQuote(),
  ]);

  // Solo se precarga si es un cliente activo de la empresa
  const defaultCustomerId = customers.some((c) => c.id === customerId) ? customerId : undefined;

  return (
    <PermissionGuard module="commercial.quotes" action="create" redirect>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Nuevo Presupuesto
          </h2>
          <p className="text-muted-foreground">
            Completá los datos para crear un nuevo presupuesto
          </p>
        </div>
        <QuoteForm
          customers={customers}
          leads={leads}
          products={products}
          defaultCustomerId={defaultCustomerId}
        />
      </div>
    </PermissionGuard>
  );
}
