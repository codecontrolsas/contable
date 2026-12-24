/**
 * Top-level activatable modules and their dependencies.
 * Empty activeModules on company = all modules active.
 */

export const ACTIVATABLE_MODULES = {
  employees: 'employees',
  equipment: 'equipment',
  documents: 'documents',
  commercial: 'commercial',
  accounting: 'accounting',
} as const;

export type ActivatableModule = (typeof ACTIVATABLE_MODULES)[keyof typeof ACTIVATABLE_MODULES];

/** Display labels */
export const MODULE_DISPLAY_LABELS: Record<ActivatableModule, string> = {
  employees: 'Empleados',
  equipment: 'Equipos',
  documents: 'Documentos',
  commercial: 'Comercial',
  accounting: 'Contabilidad',
};

/** Module descriptions */
export const MODULE_DESCRIPTIONS: Record<ActivatableModule, string> = {
  employees: 'Gestión de empleados, legajos, documentación laboral',
  equipment: 'Gestión de equipos, vehículos, mantenimiento',
  documents: 'Gestión documental, tipos de documentos, vencimientos',
  commercial: 'Ventas, compras, productos, stock, tesorería, cotizaciones',
  accounting: 'Plan de cuentas, asientos contables, informes, presupuestos',
};

/** Module icons (lucide icon names for reference) */
export const MODULE_ICONS: Record<ActivatableModule, string> = {
  employees: 'Users',
  equipment: 'Truck',
  documents: 'FileText',
  commercial: 'ShoppingCart',
  accounting: 'Calculator',
};

/**
 * Dependencies: key requires all modules in value array to be active.
 * When activating a module, its dependencies are auto-activated.
 * When deactivating a module, dependents are auto-deactivated.
 */
export const MODULE_DEPENDENCIES: Record<string, ActivatableModule[]> = {
  accounting: ['commercial'], // Accounting needs commercial for journal entries from invoices
};

/**
 * Maps permission modules (from permissions/constants.ts) to their parent activatable module.
 * If a permission module starts with any of these prefixes, it belongs to that activatable module.
 */
export const PERMISSION_MODULE_MAP: Record<string, ActivatableModule> = {
  // Main modules
  employees: 'employees',
  equipment: 'equipment',
  documents: 'documents',
  accounting: 'accounting',

  // Commercial and all sub-modules
  commercial: 'commercial',
  'commercial.arca': 'commercial',
  'commercial.followup': 'commercial',
  'commercial.opportunities': 'commercial',
  'commercial.crm-reports': 'commercial',
  'commercial.subscriptions': 'commercial',

  // Company config that depends on parent modules
  // Centros de costo los usan asientos y facturas de compra: dependen de Contabilidad
  'company.cost-centers': 'accounting',
  'company.contract-types': 'employees',
  'company.job-positions': 'employees',
  'company.job-categories': 'employees',
  'company.unions': 'employees',
  'company.collective-agreements': 'employees',

  'company.vehicle-brands': 'equipment',
  'company.vehicle-types': 'equipment',
  'company.equipment-owners': 'equipment',
  'company.sectors': 'equipment',
  'company.type-operatives': 'equipment',
  'company.contractors': 'equipment',

  'company.document-types': 'documents',
  'company.discount-presets': 'commercial',
};

/**
 * Módulos apagados a nivel sistema: no están disponibles para ninguna empresa.
 * Se ocultan del sidebar, de la pantalla de activación y de roles, sus rutas
 * devuelven 404 y checkPermission los rechaza. El código y las tablas se
 * conservan: para reactivar un módulo basta con quitarlo de esta lista.
 */
export const DISABLED_MODULES: readonly ActivatableModule[] = [
  'employees',
  'equipment',
  'documents',
];

/**
 * Rutas de los módulos apagados. Un prefijo bloquea la ruta y todas sus subrutas.
 */
export const DISABLED_ROUTE_PREFIXES: readonly string[] = [
  '/dashboard/employees',
  '/dashboard/equipment',
  '/dashboard/documents',
  '/dashboard/company/contract-types',
  '/dashboard/company/job-positions',
  '/dashboard/company/job-categories',
  '/dashboard/company/unions',
  '/dashboard/company/collective-agreements',
  '/dashboard/company/vehicle-brands',
  '/dashboard/company/vehicle-types',
  '/dashboard/company/equipment-owners',
  '/dashboard/company/sectors',
  '/dashboard/company/type-operatives',
  '/dashboard/company/contractors',
  '/eq',
];

/**
 * Devuelve el módulo activable al que pertenece un módulo de permisos, o null si no tiene.
 */
export function getParentActivatableModule(permissionModule: string): ActivatableModule | null {
  return (
    PERMISSION_MODULE_MAP[permissionModule] ||
    Object.entries(PERMISSION_MODULE_MAP).find(([prefix]) =>
      permissionModule.startsWith(prefix + '.')
    )?.[1] ||
    null
  );
}

/**
 * true si el módulo de permisos pertenece a un módulo apagado a nivel sistema.
 */
export function isModuleGloballyDisabled(permissionModule: string): boolean {
  const parentModule = getParentActivatableModule(permissionModule);
  return parentModule !== null && DISABLED_MODULES.includes(parentModule);
}

/**
 * true si la ruta pertenece a un módulo apagado a nivel sistema.
 */
export function isRouteDisabled(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return DISABLED_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
}

/**
 * Módulos que una empresa puede activar o desactivar (excluye los apagados a nivel sistema).
 */
export function getAvailableModules(): ActivatableModule[] {
  return Object.values(ACTIVATABLE_MODULES).filter((m) => !DISABLED_MODULES.includes(m));
}

/**
 * Check if a permission module is active for a company.
 * Empty activeModules = all active (backward compatible), salvo los apagados a nivel sistema.
 */
export function isModuleActiveForCompany(
  permissionModule: string,
  activeModules: string[]
): boolean {
  // Apagado a nivel sistema: nunca activo
  if (isModuleGloballyDisabled(permissionModule)) return false;

  // Empty = all active (default for existing companies)
  if (!activeModules || activeModules.length === 0) return true;

  const parentModule = getParentActivatableModule(permissionModule);

  // If no mapping found, module is always active (e.g., dashboard, company.general.*)
  if (!parentModule) return true;

  return activeModules.includes(parentModule);
}

/**
 * Resolve dependencies when toggling modules.
 * Returns the final set of active modules after applying dependency rules.
 */
export function resolveModuleDependencies(modules: ActivatableModule[]): ActivatableModule[] {
  const result = new Set(modules);

  // Add dependencies for active modules
  for (const mod of modules) {
    const deps = MODULE_DEPENDENCIES[mod];
    if (deps) {
      for (const dep of deps) {
        result.add(dep);
      }
    }
  }

  // Remove modules whose dependencies are not met
  let changed = true;
  while (changed) {
    changed = false;
    for (const mod of [...result]) {
      const deps = MODULE_DEPENDENCIES[mod];
      if (deps && !deps.every((d) => result.has(d))) {
        result.delete(mod);
        changed = true;
      }
    }
  }

  return [...result];
}

/**
 * Get modules that depend on the given module (would be deactivated if this one is).
 */
export function getDependentModules(module: ActivatableModule): ActivatableModule[] {
  return Object.entries(MODULE_DEPENDENCIES)
    .filter(([, deps]) => deps.includes(module))
    .map(([mod]) => mod as ActivatableModule);
}
