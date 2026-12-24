import { notFound } from 'next/navigation';

import {
  _EntityContactsPanel,
  getEntityContacts,
} from '@/modules/commercial/features/contacts/entity';
import { FollowupSection } from '@/modules/commercial/features/followup';
import { SubscriptionsTab } from '@/modules/commercial/features/subscriptions/SubscriptionsTab';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { Card, CardContent } from '@/shared/components/ui/card';
import { UrlTabsContent } from '@/shared/components/ui/url-tabs';
import { logger } from '@/shared/lib/logger';
import { isModuleGloballyDisabled } from '@/shared/lib/modules';
import { checkPermission } from '@/shared/lib/permissions';
import { formatDateTime } from '@/shared/utils/formatters';
import { withFallback } from '@/shared/utils/with-fallback';

import {
  getClientAccountStatement,
  getClientDeliveryNotes,
  getClientDetailById,
  getClientQuotes,
  type ClientQuote,
} from './actions.server';
import { getClientAttachments } from './attachment-actions.server';
import { _AccountStatementTab } from './components/_AccountStatementTab';
import { _ClientDetailTabs, type ClientDetailTab } from './components/_ClientDetailTabs';
import { _ClientHeader } from './components/_ClientHeader';
import { _DeliveryNotesTab } from './components/_DeliveryNotesTab';
import { _DocumentsTab } from './components/_DocumentsTab';
import { _EmployeesTab } from './components/_EmployeesTab';
import { _GeneralInfoTab } from './components/_GeneralInfoTab';
import { _QuotesTab } from './components/_QuotesTab';
import { _VehiclesTab } from './components/_VehiclesTab';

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
  const target = { kind: 'client', id } as const;

  // Sin permiso de presupuestos la pestaña queda vacía en lugar de redirigir
  const { allowed: canViewQuotes } = await checkPermission('commercial.quotes', 'view');

  // La pestaña de seguimiento solo aparece con permiso (sin redirigir)
  const { allowed: canViewFollowup } = await checkPermission('commercial.followup', 'view');
  // La pestaña de abonos también aparece solo con permiso
  const { allowed: canViewSubscriptions } = await checkPermission('commercial.subscriptions', 'view');
  const canSeeContacts = canViewFollowup
    ? (await checkPermission('commercial.contacts', 'view')).allowed
    : false;

  try {
    [client, accountStatement, deliveryNotes, attachments, quotes] = await Promise.all([
      getClientDetailById(id),
      getClientAccountStatement(id),
      getClientDeliveryNotes(id),
      // Pestañas secundarias: si fallan, la ficha se sigue mostrando
      withFallback(getClientAttachments(id), [], (error) =>
        logger.error('Error al cargar documentos del cliente', { data: { clientId: id, error } })
      ),
      canViewQuotes
        ? withFallback(getClientQuotes(id), [], (error) =>
            logger.error('Error al cargar cotizaciones del cliente', {
              data: { clientId: id, error },
            })
          )
        : Promise.resolve([]),
    ]);
  } catch {
    notFound();
  }

  // Vehículos y Empleados asignados dependen de módulos que pueden estar apagados
  const showVehicles = !isModuleGloballyDisabled('equipment');
  const showEmployees = !isModuleGloballyDisabled('employees');

  const validTabs: ClientDetailTab[] = [
    'general',
    ...(showVehicles ? (['vehicles'] as const) : []),
    ...(showEmployees ? (['employees'] as const) : []),
    'deliveries',
    'account',
    'quotes',
    ...(canViewFollowup ? (['followup'] as const) : []),
    ...(canViewSubscriptions ? (['subscriptions'] as const) : []),
    'documents',
  ];
  const currentTab: ClientDetailTab = validTabs.includes(searchParams?.tab as ClientDetailTab)
    ? (searchParams?.tab as ClientDetailTab)
    : 'general';

  return (
    <PermissionGuard module="commercial.clients" action="view" redirect>
      <div className="space-y-6">
        <_ClientHeader client={client} />

        <_ClientDetailTabs
          clientId={client.id}
          currentTab={currentTab}
          showVehicles={showVehicles}
          showEmployees={showEmployees}
          showFollowup={canViewFollowup}
          showSubscriptions={canViewSubscriptions}
        >
          <UrlTabsContent value="general" className="mt-6">
            <_GeneralInfoTab client={client} />
          </UrlTabsContent>

          {showVehicles && (
            <UrlTabsContent value="vehicles" className="mt-6">
              <_VehiclesTab client={client} />
            </UrlTabsContent>
          )}

          {showEmployees && (
            <UrlTabsContent value="employees" className="mt-6">
              <_EmployeesTab client={client} />
            </UrlTabsContent>
          )}

          <UrlTabsContent value="deliveries" className="mt-6">
            <_DeliveryNotesTab deliveryNotes={deliveryNotes} />
          </UrlTabsContent>

          <UrlTabsContent value="account" className="mt-6">
            <_AccountStatementTab accountStatement={accountStatement} />
          </UrlTabsContent>

          <UrlTabsContent value="quotes" className="mt-6">
            <_QuotesTab clientId={client.id} quotes={quotes} />
          </UrlTabsContent>

          {canViewFollowup && (
            <UrlTabsContent value="followup" className="mt-6">
              <FollowupSection
                target={target}
                contactsSlot={
                  canSeeContacts ? (
                    <_EntityContactsPanel
                      target={target}
                      contacts={await getEntityContacts(target)}
                    />
                  ) : null
                }
              />
            </UrlTabsContent>
          )}

          {canViewSubscriptions && (
            <UrlTabsContent value="subscriptions" className="mt-6">
              <PermissionGuard module="commercial.subscriptions" action="view">
                <SubscriptionsTab contractorId={client.id} />
              </PermissionGuard>
            </UrlTabsContent>
          )}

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
