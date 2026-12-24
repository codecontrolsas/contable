'use client';

import {
  Building2,
  DollarSign,
  FileText,
  FolderOpen,
  MessagesSquare,
  Package,
  Repeat,
  Truck,
  Users,
} from 'lucide-react';

import { UrlTabs, UrlTabsList, UrlTabsTrigger } from '@/shared/components/ui/url-tabs';
import { cn } from '@/shared/lib/utils';

export type ClientDetailTab =
  | 'general'
  | 'vehicles'
  | 'employees'
  | 'deliveries'
  | 'account'
  | 'quotes'
  | 'followup'
  | 'subscriptions'
  | 'documents';

interface Props {
  clientId: string;
  currentTab: ClientDetailTab;
  showVehicles: boolean;
  showEmployees: boolean;
  showFollowup: boolean;
  showSubscriptions: boolean;
  children: React.ReactNode;
}

const SM_GRID_COLS: Record<number, string> = {
  5: 'sm:grid-cols-5',
  6: 'sm:grid-cols-6',
  7: 'sm:grid-cols-7',
  8: 'sm:grid-cols-8',
  9: 'sm:grid-cols-9',
};

export function _ClientDetailTabs({
  clientId,
  currentTab,
  showVehicles,
  showEmployees,
  showFollowup,
  showSubscriptions,
  children,
}: Props) {
  const tabCount =
    5 +
    (showVehicles ? 1 : 0) +
    (showEmployees ? 1 : 0) +
    (showFollowup ? 1 : 0) +
    (showSubscriptions ? 1 : 0);

  return (
    <UrlTabs
      value={currentTab}
      paramName="tab"
      baseUrl={`/dashboard/company/commercial/clients/${clientId}`}
      className="w-full"
    >
      <UrlTabsList className={cn('grid w-full grid-cols-4 h-auto sm:h-10', SM_GRID_COLS[tabCount])}>
        <UrlTabsTrigger
          value="general"
          className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
        >
          <Building2 className="h-4 w-4" />
          <span className="hidden sm:inline">Información General</span>
          <span className="sm:hidden text-xs">General</span>
        </UrlTabsTrigger>
        {showVehicles && (
          <UrlTabsTrigger
            value="vehicles"
            className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
          >
            <Truck className="h-4 w-4" />
            <span className="hidden sm:inline">Vehículos</span>
            <span className="sm:hidden text-xs">Vehículos</span>
          </UrlTabsTrigger>
        )}
        {showEmployees && (
          <UrlTabsTrigger
            value="employees"
            className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
          >
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline">Empleados</span>
            <span className="sm:hidden text-xs">Empleados</span>
          </UrlTabsTrigger>
        )}
        <UrlTabsTrigger
          value="deliveries"
          className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
        >
          <Package className="h-4 w-4" />
          <span className="hidden sm:inline">Remitos</span>
          <span className="sm:hidden text-xs">Remitos</span>
        </UrlTabsTrigger>
        <UrlTabsTrigger
          value="account"
          className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
        >
          <DollarSign className="h-4 w-4" />
          <span className="hidden sm:inline">Cuenta Corriente</span>
          <span className="sm:hidden text-xs">Cuenta</span>
        </UrlTabsTrigger>
        <UrlTabsTrigger
          value="quotes"
          className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
        >
          <FileText className="h-4 w-4" />
          <span className="hidden sm:inline">Cotizaciones</span>
          <span className="sm:hidden text-xs">Cotiz.</span>
        </UrlTabsTrigger>
        {showFollowup && (
          <UrlTabsTrigger
            value="followup"
            className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
          >
            <MessagesSquare className="h-4 w-4" />
            <span className="hidden sm:inline">Seguimiento</span>
            <span className="sm:hidden text-xs">Seguim.</span>
          </UrlTabsTrigger>
        )}
        {showSubscriptions && (
          <UrlTabsTrigger
            value="subscriptions"
            className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
          >
            <Repeat className="h-4 w-4" />
            <span className="hidden sm:inline">Abonos</span>
            <span className="sm:hidden text-xs">Abonos</span>
          </UrlTabsTrigger>
        )}
        <UrlTabsTrigger
          value="documents"
          className="flex items-center justify-center gap-2 py-2 sm:py-1.5"
        >
          <FolderOpen className="h-4 w-4" />
          <span className="hidden sm:inline">Documentos</span>
          <span className="sm:hidden text-xs">Docs</span>
        </UrlTabsTrigger>
      </UrlTabsList>

      {children}
    </UrlTabs>
  );
}
