import { describe, expect, it } from 'vitest';

import {
  getAvailableModules,
  isModuleActiveForCompany,
  isModuleGloballyDisabled,
  isRouteDisabled,
} from './constants';

describe('módulos apagados a nivel sistema', () => {
  it('marca como apagados empleados, equipos, documentos y sus catálogos', () => {
    expect(isModuleGloballyDisabled('employees')).toBe(true);
    expect(isModuleGloballyDisabled('equipment')).toBe(true);
    expect(isModuleGloballyDisabled('documents')).toBe(true);
    expect(isModuleGloballyDisabled('company.unions')).toBe(true);
    expect(isModuleGloballyDisabled('company.vehicle-brands')).toBe(true);
    expect(isModuleGloballyDisabled('company.document-types')).toBe(true);
  });

  it('no apaga comercial, contabilidad, centros de costo ni plantillas de PDF', () => {
    expect(isModuleGloballyDisabled('commercial.expenses')).toBe(false);
    expect(isModuleGloballyDisabled('accounting.entries')).toBe(false);
    expect(isModuleGloballyDisabled('company.cost-centers')).toBe(false);
    expect(isModuleGloballyDisabled('company.documents')).toBe(false);
    expect(isModuleGloballyDisabled('dashboard')).toBe(false);
  });

  it('un módulo apagado no está activo aunque activeModules esté vacío', () => {
    expect(isModuleActiveForCompany('employees', [])).toBe(false);
    expect(isModuleActiveForCompany('employees', ['employees', 'commercial'])).toBe(false);
    expect(isModuleActiveForCompany('commercial.clients', [])).toBe(true);
    expect(isModuleActiveForCompany('commercial.arca', ['commercial'])).toBe(true);
    expect(isModuleActiveForCompany('commercial.arca', ['accounting'])).toBe(false);
  });

  it('centros de costo dependen de contabilidad', () => {
    expect(isModuleActiveForCompany('company.cost-centers', ['commercial'])).toBe(false);
    expect(isModuleActiveForCompany('company.cost-centers', ['commercial', 'accounting'])).toBe(
      true
    );
  });

  it('la pantalla de activación solo ofrece comercial y contabilidad', () => {
    expect(getAvailableModules()).toEqual(['commercial', 'accounting']);
  });
});

describe('isRouteDisabled', () => {
  it('bloquea las rutas de los módulos apagados y sus subrutas', () => {
    expect(isRouteDisabled('/dashboard/employees')).toBe(true);
    expect(isRouteDisabled('/dashboard/employees/123/edit')).toBe(true);
    expect(isRouteDisabled('/dashboard/equipment/new')).toBe(true);
    expect(isRouteDisabled('/dashboard/documents')).toBe(true);
    expect(isRouteDisabled('/dashboard/company/unions')).toBe(true);
    expect(isRouteDisabled('/eq/abc')).toBe(true);
  });

  it('no bloquea Documentos de Empresa ni las Plantillas de PDF', () => {
    expect(isRouteDisabled('/dashboard/company/documents')).toBe(false);
    expect(isRouteDisabled('/dashboard/company/documents/')).toBe(false);
    expect(isRouteDisabled('/dashboard/company/documents/templates')).toBe(false);
    expect(isRouteDisabled('/dashboard/company/documents/templates/invoice')).toBe(false);
  });

  it('no bloquea rutas parecidas de otros módulos', () => {
    expect(isRouteDisabled('/dashboard/commercial/expenses')).toBe(false);
    expect(isRouteDisabled('/dashboard/company/cost-centers')).toBe(false);
    expect(isRouteDisabled('/dashboard/employees-report')).toBe(false);
    expect(isRouteDisabled('/equivalences')).toBe(false);
    expect(isRouteDisabled('/dashboard')).toBe(false);
  });
});
