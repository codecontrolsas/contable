import {
  BadgePercent,
  BarChart3,
  Building2,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Package,
  Search,
  Shield,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { Module } from '@/shared/lib/permissions';

// Datos del menú de Gestión (sin JSX, importable desde tests).

export interface NavItem {
  title: string;
  href: string;
  icon?: LucideIcon;
  disabled?: boolean;
  module?: Module | null; // null = siempre visible, sin módulo = siempre visible
}

export interface NavSubGroup {
  title: string;
  icon: LucideIcon;
  items: NavItem[];
}

export interface NavItemWithSub {
  title: string;
  href?: string;
  icon?: LucideIcon;
  disabled?: boolean;
  module?: Module | null;
  items?: NavItem[];
  subGroups?: NavSubGroup[];
}

// Navegación principal
export const navMain: NavItemWithSub[] = [
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, module: null },
  {
    title: 'Ventas',
    icon: TrendingUp,
    items: [
      {
        title: 'Clientes',
        href: '/dashboard/company/commercial/clients',
        module: 'commercial.clients',
      },
      {
        title: 'Remitos de Entrega',
        href: '/dashboard/commercial/delivery-notes',
        module: 'commercial.delivery-notes',
      },
      {
        title: 'Facturas de Venta',
        href: '/dashboard/commercial/invoices',
        module: 'commercial.invoices',
      },
    ],
  },
  {
    title: 'Compras',
    icon: ShoppingBag,
    items: [
      {
        title: 'Proveedores',
        href: '/dashboard/commercial/suppliers',
        module: 'commercial.suppliers',
      },
      {
        title: 'Órdenes de Compra',
        href: '/dashboard/commercial/purchase-orders',
        module: 'commercial.purchase-orders',
      },
      {
        title: 'Facturas de Compra',
        href: '/dashboard/commercial/purchases',
        module: 'commercial.purchases',
      },
      {
        title: 'Remitos de Recepción',
        href: '/dashboard/commercial/receiving-notes',
        module: 'commercial.receiving-notes',
      },
      { title: 'Gastos', href: '/dashboard/commercial/expenses', module: 'commercial.expenses' },
    ],
  },
  {
    title: 'Tesorería',
    icon: Wallet,
    items: [
      {
        title: 'Flujo de Caja',
        href: '/dashboard/commercial/treasury/cashflow',
        module: 'commercial.treasury.cashflow',
      },
      {
        title: 'Cajas',
        href: '/dashboard/commercial/treasury/cash-registers',
        module: 'commercial.treasury.cash-registers',
      },
      {
        title: 'Cuentas',
        href: '/dashboard/commercial/treasury/bank-accounts',
        module: 'commercial.treasury.bank-accounts',
      },
      {
        title: 'Cheques',
        href: '/dashboard/commercial/treasury/checks',
        module: 'commercial.treasury.checks',
      },
      {
        title: 'Recibos de Cobro',
        href: '/dashboard/commercial/treasury/receipts',
        module: 'commercial.treasury.receipts',
      },
      {
        title: 'Órdenes de Pago',
        href: '/dashboard/commercial/treasury/payment-orders',
        module: 'commercial.treasury.payment-orders',
      },
      {
        title: 'Socios',
        href: '/dashboard/commercial/treasury/partners',
        module: 'commercial.treasury.partners',
      },
      {
        title: 'Tarjetas',
        href: '/dashboard/commercial/treasury/cards',
        module: 'commercial.treasury.cards',
      },
      {
        title: 'Cuotas de Tarjeta',
        href: '/dashboard/commercial/treasury/card-installments',
        module: 'commercial.treasury.cards',
      },
      {
        title: 'Retenciones',
        href: '/dashboard/commercial/treasury/withholdings',
        module: 'commercial.treasury.receipts',
      },
      {
        title: 'Proyecciones',
        href: '/dashboard/commercial/treasury/projections',
        module: 'commercial.treasury.projections',
      },
      {
        title: 'Saldos Pendientes',
        href: '/dashboard/commercial/account-balances',
        module: 'commercial',
      },
    ],
  },
  {
    title: 'Comercial',
    icon: ShoppingCart,
    items: [
      { title: 'Leads', href: '/dashboard/company/commercial/leads', module: 'commercial.leads' },
      {
        title: 'Seguimiento',
        href: '/dashboard/company/commercial/followup',
        module: 'commercial.followup',
      },
      {
        title: 'Contactos',
        href: '/dashboard/company/commercial/contacts',
        module: 'commercial.contacts',
      },
      {
        title: 'Cotizaciones',
        href: '/dashboard/company/commercial/quotes',
        module: 'commercial.quotes',
      },
      {
        title: 'Oportunidades',
        href: '/dashboard/company/commercial/opportunities',
        module: 'commercial.opportunities',
      },
    ],
  },
  {
    title: 'Almacenes',
    icon: Package,
    items: [
      {
        title: 'Almacenes',
        href: '/dashboard/commercial/warehouses',
        module: 'commercial.warehouses',
      },
      { title: 'Productos', href: '/dashboard/commercial/products', module: 'commercial.products' },
      {
        title: 'Listas de Precios',
        href: '/dashboard/commercial/price-lists',
        module: 'commercial.price-lists',
      },
      { title: 'Inventario', href: '/dashboard/commercial/stock', module: 'commercial.stock' },
      {
        title: 'Movimientos',
        href: '/dashboard/commercial/movements',
        module: 'commercial.movements',
      },
      {
        title: 'Equivalencias',
        href: '/dashboard/commercial/equivalences',
        module: 'commercial.equivalences',
      },
    ],
  },
  { title: 'Empleados', href: '/dashboard/employees', icon: Users, module: 'employees' },
  { title: 'Equipos', href: '/dashboard/equipment', icon: Truck, module: 'equipment' },
  { title: 'Documentos', href: '/dashboard/documents', icon: FileText, module: 'documents' },
  {
    title: 'Contabilidad',
    icon: Wallet,
    items: [
      { title: 'Dashboard', href: '/dashboard/accounting', module: 'accounting' },
      {
        title: 'Saldos de Apertura',
        href: '/dashboard/company/accounting/opening-balances',
        module: 'accounting.opening-balances',
      },
      {
        title: 'Asientos',
        href: '/dashboard/company/accounting/entries',
        module: 'accounting.entries',
      },
      {
        title: 'Presupuestos',
        href: '/dashboard/company/accounting/budgets',
        module: 'accounting.budgets',
      },
      {
        title: 'Bienes de Uso',
        href: '/dashboard/company/accounting/fixed-assets',
        module: 'accounting.fixed-assets',
      },
      {
        title: 'Informes',
        href: '/dashboard/company/accounting/reports',
        module: 'accounting.reports',
      },
      {
        title: 'Cierre Ejercicio',
        href: '/dashboard/company/accounting/fiscal-year-close',
        module: 'accounting.fiscal-year-close',
      },
      {
        title: 'Recurrentes',
        href: '/dashboard/company/accounting/recurring-entries',
        module: 'accounting.recurring-entries',
      },
    ],
  },
];

// Configuración con subitems colapsables y subgrupos
export const getNavConfig = (isSingleMode: boolean, activeCompanyId?: string): NavItemWithSub[] => [
  {
    title: 'Configuración',
    icon: Building2,
    subGroups: [
      {
        title: 'Administración',
        icon: Shield,
        items: [
          {
            title: 'Usuarios',
            href: '/dashboard/company/general/users',
            module: 'company.general.users',
          },
          {
            title: 'Roles',
            href: '/dashboard/company/general/roles',
            module: 'company.general.roles',
          },
          {
            title: 'Auditoría',
            href: '/dashboard/company/general/audit',
            module: 'company.general.audit',
          },
          {
            title: 'Módulos',
            href: '/dashboard/company/modules',
            module: 'company.general.users',
          },
          {
            title: 'Lectura con IA',
            href: '/dashboard/company/document-ai',
            module: 'company.general.users',
          },
        ],
      },
      {
        title: 'General',
        icon: Building2,
        items: [
          {
            title: isSingleMode ? 'Empresa' : 'Empresas',
            href:
              isSingleMode && activeCompanyId
                ? `/dashboard/companies/${activeCompanyId}`
                : '/dashboard/companies',
            module: null, // Siempre visible - el usuario necesita ver su empresa
          },
          {
            title: 'Centros de Costo',
            href: '/dashboard/company/cost-centers',
            module: 'company.cost-centers',
          },
          {
            title: 'Documentos',
            href: '/dashboard/company/documents',
            module: 'company.documents',
          },
          {
            title: 'Plantillas de PDF',
            href: '/dashboard/company/documents/templates',
            module: 'company.documents',
          },
          {
            title: 'Dashboard',
            href: '/dashboard/company/dashboard-settings',
            module: null, // Siempre visible - cada usuario configura su propio dashboard
          },
        ],
      },
      {
        title: 'RRHH',
        icon: Users,
        items: [
          {
            title: 'Tipos de Contrato',
            href: '/dashboard/company/contract-types',
            module: 'company.contract-types',
          },
          {
            title: 'Puestos de Trabajo',
            href: '/dashboard/company/job-positions',
            module: 'company.job-positions',
          },
          { title: 'Sindicatos', href: '/dashboard/company/unions', module: 'company.unions' },
          {
            title: 'Convenios',
            href: '/dashboard/company/collective-agreements',
            module: 'company.collective-agreements',
          },
          {
            title: 'Categorías',
            href: '/dashboard/company/job-categories',
            module: 'company.job-categories',
          },
        ],
      },
      {
        title: 'Equipos',
        icon: Truck,
        items: [
          {
            title: 'Marcas',
            href: '/dashboard/company/vehicle-brands',
            module: 'company.vehicle-brands',
          },
          {
            title: 'Tipos de Equipo',
            href: '/dashboard/company/vehicle-types',
            module: 'company.vehicle-types',
          },
          {
            title: 'Titulares',
            href: '/dashboard/company/equipment-owners',
            module: 'company.equipment-owners',
          },
          { title: 'Sectores', href: '/dashboard/company/sectors', module: 'company.sectors' },
          {
            title: 'Tipos Operativos',
            href: '/dashboard/company/type-operatives',
            module: 'company.type-operatives',
          },
          {
            title: 'Contratistas',
            href: '/dashboard/company/contractors',
            module: 'company.contractors',
          },
        ],
      },
      {
        title: 'Almacenes',
        icon: Package,
        items: [
          {
            title: 'Categorías',
            href: '/dashboard/commercial/categories',
            module: 'commercial.categories',
          },
        ],
      },
      {
        title: 'Comercial',
        icon: BadgePercent,
        items: [
          {
            title: 'Descuentos Predefinidos',
            href: '/dashboard/company/discount-presets',
            module: 'company.discount-presets',
          },
          {
            title: 'Puntos de Venta',
            href: '/dashboard/commercial/points-of-sale',
            module: 'commercial.points-of-sale',
          },
          {
            title: 'ARCA',
            href: '/dashboard/commercial/arca',
            module: 'commercial.arca',
          },
          {
            title: 'Secuencias de seguimiento',
            href: '/dashboard/company/crm-sequences',
            module: 'commercial.followup',
          },
        ],
      },
      {
        title: 'Contabilidad',
        icon: Wallet,
        items: [
          {
            title: 'Plan de Cuentas',
            href: '/dashboard/company/accounting/accounts',
            module: 'accounting.accounts',
          },
          {
            title: 'Configuración',
            href: '/dashboard/company/accounting/settings',
            module: 'accounting.settings',
          },
        ],
      },
    ],
  },
  {
    title: 'Reportes',
    icon: BarChart3,
    items: [
      { title: 'Reportes de Ventas', href: '/dashboard/commercial/reports', module: 'commercial' },
      {
        title: 'Informes Impositivos',
        href: '/dashboard/commercial/reports/tax',
        module: 'commercial.invoices',
      },
      {
        title: 'Reportes de Compras',
        href: '/dashboard/commercial/purchase-reports',
        module: 'commercial',
      },
      {
        title: 'Reportes Comerciales',
        href: '/dashboard/company/commercial/crm-reports',
        module: 'commercial.crm-reports',
      },
    ],
  },
];

// Navegación secundaria
export const navSecondary: NavItem[] = [
  { title: 'Ayuda', href: '/dashboard/help', icon: HelpCircle },
  { title: 'Buscar', href: '/dashboard/search', icon: Search, disabled: true },
];

/** Todos los href del menú (items y subgrupos), en orden de aparición. */
export function collectNavHrefs(items: NavItemWithSub[]): string[] {
  return items.flatMap((item) => [
    ...(item.href ? [item.href] : []),
    ...(item.items?.map((i) => i.href) ?? []),
    ...(item.subGroups?.flatMap((g) => g.items.map((i) => i.href)) ?? []),
  ]);
}
