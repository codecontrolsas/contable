import { prisma } from '@/shared/lib/prisma';

interface PartyQuery {
  id: string;
  taxId: string | null;
  kind: 'SUPPLIER' | 'CUSTOMER';
}

/** Variantes con las que puede estar guardado un CUIT: solo dígitos y con guiones. */
function taxIdVariants(taxId: string): string[] {
  const digits = taxId.replace(/\D/g, '');
  if (digits.length !== 11) return [taxId, digits].filter(Boolean);
  return [digits, `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`];
}

/**
 * Para cada movimiento con CUIT de contraparte, busca el proveedor (egresos) o cliente (ingresos)
 * de la empresa con ese CUIT. Devuelve movementId → id; si hay más de uno, no sugiere ninguno.
 */
export async function suggestPartiesByTaxId(
  companyId: string,
  queries: PartyQuery[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const withTax = queries.filter((q): q is PartyQuery & { taxId: string } => Boolean(q.taxId));
  if (withTax.length === 0) return result;

  const variantsOf = (kind: PartyQuery['kind']) => [
    ...new Set(withTax.filter((q) => q.kind === kind).flatMap((q) => taxIdVariants(q.taxId))),
  ];
  const supplierTaxIds = variantsOf('SUPPLIER');
  const customerTaxIds = variantsOf('CUSTOMER');

  const [suppliers, customers] = await Promise.all([
    supplierTaxIds.length
      ? prisma.supplier.findMany({
          where: { companyId, status: 'ACTIVE', taxId: { in: supplierTaxIds } },
          select: { id: true, taxId: true },
        })
      : [],
    customerTaxIds.length
      ? prisma.contractor.findMany({
          where: { companyId, isActive: true, taxId: { in: customerTaxIds } },
          select: { id: true, taxId: true },
        })
      : [],
  ]);

  for (const q of withTax) {
    const pool = q.kind === 'SUPPLIER' ? suppliers : customers;
    const variants = taxIdVariants(q.taxId);
    const matches = pool.filter((p) => p.taxId !== null && variants.includes(p.taxId));
    if (matches.length === 1) result.set(q.id, matches[0].id);
  }
  return result;
}
