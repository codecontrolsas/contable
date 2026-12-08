import { notFound } from 'next/navigation';

import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { Card, CardContent } from '@/shared/components/ui/card';
import { UrlTabsContent } from '@/shared/components/ui/url-tabs';
import { formatDateTime } from '@/shared/utils/formatters';
import { checkPermission } from '@/shared/lib/permissions';
import { logger } from '@/shared/lib/logger';
import { withFallback } from '@/shared/utils/with-fallback';

import {
  getClientDetailById,
  getClientAccountStatement,
  getClientDeliveryNotes,
  getClientQuotes,
  type ClientQuote,
} from './actions.server';
import { getClientAttachments } from './attachment-actions.server';
import { _ClientHeader } from './components/_ClientHeader';
import { _ClientDetailTabs, type ClientDetailTab } from './components/_ClientDetailTabs';
import { _GeneralInfoTab } from './components/_GeneralInfoTab';
import { _VehiclesTab } from './components/_VehiclesTab';
import { _EmployeesTab } from './components/_EmployeesTab';
import { _DeliveryNotesTab } from './components/_DeliveryNotesTab';
import { _AccountStatementTab } from './components/_AccountStatementTab';
import { _QuotesTab } from './components/_QuotesTab';
import { _DocumentsTab } from './components/_DocumentsTab';

interface Props {
  id: string;
  searchParams?: { tab?: string };
}

export async function ClientDetail({ id, searchParams }: Props) {
  let client;
  let accountStatement;
  let deliveryNotes;
  let attachments;
  let quotes: ClientQuote[] = [];

  // Sin permiso de presupuestos la pestaña queda vacía en lugar de redirigir
  const { allowed: canViewQuotes } = await checkPermission('commercial.quotes', 'view');

  try {
    [client, accountStatement, deliveryNotes, attachments, quotes] = await Promise.all([
      getClientDetailById(id),
      getClientAccountStatement(id),
      getClientDeliveryNotes(id),
      // Pestañas secundarias: si fallan, la ficha se sigue mostrando
      withFallback(getClientAttachments(id), [], (error) =>
        logger.error('Error al cargar documentos del cliente', { data: { clientId: id, error } }),
      ),
      canViewQuotes
        ? withFallback(getClientQuotes(id), [], (error) =>
            logger.error('Error al cargar cotizaciones del cliente', { data: { clientId: id, error } }),
          )
        : Promise.resolve([]),
    ]);
  } catch {
    notFound();
  }

  const validTabs: ClientDetailTab[] = [
    'general',
    'vehicles',
    'employees',
    'deliveries',
    'account',
    'quotes',
    'documents',
  ];
  const currentTab: ClientDetailTab = validTabs.includes(searchParams?.tab as ClientDetailTab)
    ? (searchParams?.tab as ClientDetailTab)
    : 'general';

  return (
    <PermissionGuard module="commercial.clients" action="view" redirect>
      <div className="space-y-6">
        <_ClientHeader client={client} />

        <_ClientDetailTabs clientId={client.id} currentTab={currentTab}>
          <UrlTabsContent value="general" className="mt-6">
            <_GeneralInfoTab client={client} />
          </UrlTabsContent>

          <UrlTabsContent value="vehicles" className="mt-6">
            <_VehiclesTab client={client} />
          </UrlTabsContent>

          <UrlTabsContent value="employees" className="mt-6">
            <_EmployeesTab client={client} />
          </UrlTabsContent>

          <UrlTabsContent value="deliveries" className="mt-6">
            <_DeliveryNotesTab deliveryNotes={deliveryNotes} />
          </UrlTabsContent>

          <UrlTabsContent value="account" className="mt-6">
            <_AccountStatementTab accountStatement={accountStatement} />
          </UrlTabsContent>

          <UrlTabsContent value="quotes" className="mt-6">
            <_QuotesTab clientId={client.id} quotes={quotes} />
          </UrlTabsContent>

          <UrlTabsContent value="documents" className="mt-6">
            <_DocumentsTab clientId={client.id} attachments={attachments} />
          </UrlTabsContent>
        </_ClientDetailTabs>

        {/* Timestamps */}
        <Card>
          <CardContent className="py-4">
            <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>Creado: {formatDateTime(client.createdAt)}</span>
              <span>Última actualización: {formatDateTime(client.updatedAt)}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </PermissionGuard>
  );
}
