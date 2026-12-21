export {
  ACTIVATABLE_MODULES,
  DISABLED_MODULES,
  DISABLED_ROUTE_PREFIXES,
  MODULE_DEPENDENCIES,
  MODULE_DESCRIPTIONS,
  MODULE_DISPLAY_LABELS,
  MODULE_ICONS,
  PERMISSION_MODULE_MAP,
  getAvailableModules,
  getDependentModules,
  getParentActivatableModule,
  isModuleActiveForCompany,
  isModuleGloballyDisabled,
  isRouteDisabled,
  resolveModuleDependencies,
} from './constants';
export type { ActivatableModule } from './constants';
