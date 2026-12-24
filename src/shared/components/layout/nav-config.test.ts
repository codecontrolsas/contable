import { describe, expect, it } from 'vitest';

import { collectNavHrefs, getNavConfig, navMain } from './nav-config';

// Mapa literal href → module del menú de Gestión antes de la reorganización.
const EXPECTED_MODULES: Record<string, string | null> = {
  '/dashboard': null,
  '/dashboard/employees': 'employees',
  '/dashboard/equipment': 'equipment',
  '/dashboard/documents': 'documents',
  '/dashboard/accounting': 'accounting',
  '/dashboard/company/accounting/opening-balances': 'accounting.opening-balances',
  '/dashboard/company/accounting/entries': 'accounting.entries',
  '/dashboard/company/accounting/budgets': 'accounting.budgets',
  '/dashboard/company/accounting/fixed-assets': 'accounting.fixed-assets',
  '/dashboard/company/accounting/reports': 'accounting.reports',
  '/dashboard/company/accounting/fiscal-year-close': 'accounting.fiscal-year-close',
  '/dashboard/company/accounting/recurring-entries': 'accounting.recurring-entries',
  '/dashboard/company/commercial/clients': 'commercial.clients',
  '/dashboard/company/commercial/leads': 'commercial.leads',
  '/dashboard/company/commercial/followup': 'commercial.followup',
  '/dashboard/company/commercial/opportunities': 'commercial.opportunities',
  '/dashboard/company/commercial/contacts': 'commercial.contacts',
  '/dashboard/company/commercial/quotes': 'commercial.quotes',
  '/dashboard/commercial/points-of-sale': 'commercial.points-of-sale',
  '/dashboard/commercial/arca': 'commercial.arca',
  '/dashboard/commercial/delivery-notes': 'commercial.delivery-notes',
  '/dashboard/commercial/invoices': 'commercial.invoices',
  '/dashboard/commercial/reports': 'commercial',
  '/dashboard/commercial/reports/tax': 'commercial.invoices',
  '/dashboard/commercial/suppliers': 'commercial.suppliers',
  '/dashboard/commercial/purchase-orders': 'commercial.purchase-orders',
  '/dashboard/commercial/purchases': 'commercial.purchases',
  '/dashboard/commercial/receiving-notes': 'commercial.receiving-notes',
  '/dashboard/commercial/purchase-reports': 'commercial',
  '/dashboard/company/commercial/crm-reports': 'commercial.crm-reports',
  '/dashboard/commercial/expenses': 'commercial.expenses',
  '/dashboard/commercial/treasury/cashflow': 'commercial.treasury.cashflow',
  '/dashboard/commercial/treasury/cash-registers': 'commercial.treasury.cash-registers',
  '/dashboard/commercial/treasury/bank-accounts': 'commercial.treasury.bank-accounts',
  '/dashboard/commercial/treasury/checks': 'commercial.treasury.checks',
  '/dashboard/commercial/treasury/receipts': 'commercial.treasury.receipts',
  '/dashboard/commercial/treasury/payment-orders': 'commercial.treasury.payment-orders',
  '/dashboard/commercial/treasury/partners': 'commercial.treasury.partners',
  '/dashboard/commercial/treasury/cards': 'commercial.treasury.cards',
  '/dashboard/commercial/treasury/card-installments': 'commercial.treasury.cards',
  '/dashboard/commercial/treasury/withholdings': 'commercial.treasury.receipts',
  '/dashboard/commercial/treasury/projections': 'commercial.treasury.projections',
  '/dashboard/commercial/account-balances': 'commercial',
  '/dashboard/commercial/warehouses': 'commercial.warehouses',
  '/dashboard/commercial/products': 'commercial.products',
  '/dashboard/commercial/price-lists': 'commercial.price-lists',
  '/dashboard/commercial/stock': 'commercial.stock',
  '/dashboard/commercial/movements': 'commercial.movements',
  '/dashboard/commercial/equivalences': 'commercial.equivalences',
  '/dashboard/company/general/users': 'company.general.users',
  '/dashboard/company/general/roles': 'company.general.roles',
  '/dashboard/company/general/audit': 'company.general.audit',
  '/dashboard/company/modules': 'company.general.users',
  '/dashboard/company/document-ai': 'company.general.users',
  '/dashboard/company/cost-centers': 'company.cost-centers',
  '/dashboard/company/documents': 'company.documents',
  '/dashboard/company/documents/templates': 'company.documents',
  '/dashboard/company/dashboard-settings': null,
  '/dashboard/company/contract-types': 'company.contract-types',
  '/dashboard/company/job-positions': 'company.job-positions',
  '/dashboard/company/unions': 'company.unions',
  '/dashboard/company/collective-agreements': 'company.collective-agreements',
  '/dashboard/company/job-categories': 'company.job-categories',
  '/dashboard/company/vehicle-brands': 'company.vehicle-brands',
  '/dashboard/company/vehicle-types': 'company.vehicle-types',
  '/dashboard/company/equipment-owners': 'company.equipment-owners',
  '/dashboard/company/sectors': 'company.sectors',
  '/dashboard/company/type-operatives': 'company.type-operatives',
  '/dashboard/company/contractors': 'company.contractors',
  '/dashboard/commercial/categories': 'commercial.categories',
  '/dashboard/company/discount-presets': 'company.discount-presets',
  '/dashboard/company/crm-sequences': 'commercial.followup',
  '/dashboard/company/accounting/accounts': 'accounting.accounts',
  '/dashboard/company/accounting/settings': 'accounting.settings',
  '/dashboard/companies': null,
};

const allItems = () => [...navMain, ...getNavConfig(false, 'x')];

function moduleByHref(): Record<string, string | null> {
  const map: Record<string, string | null> = {};
  const visit = (items: { href?: string; module?: string | null }[]) => {
    for (const item of items) if (item.href) map[item.href] = item.module ?? null;
  };
  for (const top of allItems()) {
    visit([top]);
    if (top.items) visit(top.items);
    for (const g of top.subGroups ?? []) visit(g.items);
  }
  return map;
}

describe('nav-config', () => {
  it('conserva exactamente los mismos hrefs', () => {
    const hrefs = new Set(collectNavHrefs(allItems()));
    expect(hrefs).toEqual(new Set(Object.keys(EXPECTED_MODULES)));
  });

  it('no repite hrefs', () => {
    const hrefs = collectNavHrefs(allItems());
    expect(hrefs.length).toBe(new Set(hrefs).size);
  });

  it('no cambia ningún module', () => {
    expect(moduleByHref()).toEqual(EXPECTED_MODULES);
  });

  it('ordena los grupos principales', () => {
    expect(navMain.map((i) => i.title).slice(0, 6)).toEqual([
      'Dashboard',
      'Ventas',
      'Compras',
      'Tesorería',
      'Comercial',
      'Almacenes',
    ]);
  });

  it('agrupa Configuración y Reportes, sin Sistema', () => {
    expect(getNavConfig(false, 'x').map((i) => i.title)).toEqual(['Configuración', 'Reportes']);
  });

  it('Reportes incluye Reportes Comerciales', () => {
    const reportes = getNavConfig(false, 'x').find((i) => i.title === 'Reportes');
    expect(reportes?.items?.map((i) => i.href)).toContain('/dashboard/company/commercial/crm-reports');
  });

  it('el grupo Comercial lista leads, seguimiento, contactos, cotizaciones y oportunidades', () => {
    const comercial = navMain.find((i) => i.title === 'Comercial');
    expect(comercial?.items?.map((i) => i.title)).toEqual([
      'Leads',
      'Seguimiento',
      'Contactos',
      'Cotizaciones',
      'Oportunidades',
    ]);
  });
});
