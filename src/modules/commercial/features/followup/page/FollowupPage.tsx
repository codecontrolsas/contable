import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getFollowupPageData } from './actions.server';
import { _CommitmentRow, _EmailRow, _LeadRow, _QuoteRow, _StalledOpportunityRow, _SubscriptionDueRow } from './components/_FollowupRow';
import { _FollowupSectionList } from './components/_FollowupSectionList';

/** Pantalla "Seguimiento": todo lo pendiente con leads y clientes, por urgencia. */
export async function FollowupPage() {
  const data = await getFollowupPageData();

  return (
    <PermissionGuard module="commercial.followup" action="view" redirect>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Seguimiento</h1>
          <p className="text-muted-foreground">Compromisos, correos y leads que necesitan tu atención</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <_FollowupSectionList title="Vencidos" count={data.overdue.length} tone="danger" emptyText="No tenés compromisos vencidos.">
            {data.overdue.map((c) => <_CommitmentRow key={c.id} row={c} />)}
          </_FollowupSectionList>
          <_FollowupSectionList title="Para hoy" count={data.today.length} emptyText="Nada para hoy.">
            {data.today.map((c) => <_CommitmentRow key={c.id} row={c} />)}
          </_FollowupSectionList>
          <_FollowupSectionList title="Próximos 7 días" count={data.upcoming.length} emptyText="No hay compromisos en los próximos 7 días.">
            {data.upcoming.map((c) => <_CommitmentRow key={c.id} row={c} />)}
          </_FollowupSectionList>
          <_FollowupSectionList
            title="Esperando de ellos"
            description="Lo que nos comprometieron a entregar o responder"
            count={data.waitingOnThem.length}
            emptyText="No estás esperando nada de nadie."
          >
            {data.waitingOnThem.map((c) => <_CommitmentRow key={c.id} row={c} />)}
          </_FollowupSectionList>
          <_FollowupSectionList title="Correos por enviar" count={data.emailsToSend.length} emptyText="No hay correos pendientes de enviar.">
            {data.emailsToSend.map((e) => <_EmailRow key={e.id} row={e} />)}
          </_FollowupSectionList>
          <_FollowupSectionList
            title="Correos sin respuesta"
            description="Enviados hace más de 7 días sin respuesta registrada"
            count={data.emailsNoReply.length}
            emptyText="Todos los correos enviados tuvieron respuesta o son recientes."
          >
            {data.emailsNoReply.map((e) => <_EmailRow key={e.id} row={e} />)}
          </_FollowupSectionList>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <PermissionGuard module="commercial.opportunities" action="view">
            <_FollowupSectionList
              title="Oportunidades trabadas"
              description="Oportunidades abiertas sin próximo paso, con el paso vencido o sin movimiento"
              count={data.stalledOpportunities.length}
              tone="danger"
              emptyText="No hay oportunidades trabadas."
            >
              {data.stalledOpportunities.map((o) => <_StalledOpportunityRow key={o.id} row={o} />)}
            </_FollowupSectionList>
          </PermissionGuard>
          <PermissionGuard module="commercial.quotes" action="view">
            <_FollowupSectionList
              title="Presupuestos sin respuesta"
              description="Enviados hace más de 7 días y todavía sin respuesta"
              count={data.quotesNoReply.length}
              emptyText="Todos los presupuestos enviados son recientes o ya tuvieron respuesta."
            >
              {data.quotesNoReply.map((q) => <_QuoteRow key={q.id} row={q} kind="noReply" />)}
            </_FollowupSectionList>
            <_FollowupSectionList
              title="Presupuestos por vencer"
              description="Enviados que vencen en los próximos 7 días"
              count={data.quotesExpiring.length}
              emptyText="Ningún presupuesto enviado vence esta semana."
            >
              {data.quotesExpiring.map((q) => <_QuoteRow key={q.id} row={q} kind="expiring" />)}
            </_FollowupSectionList>
          </PermissionGuard>
        </div>

        <PermissionGuard module="commercial.subscriptions" action="view">
          <_FollowupSectionList
            title="Abonos por vencer"
            description="Abonos vigentes que vencen en los próximos 30 días o ya vencieron y se están renovando"
            count={data.subscriptionsDue.length}
            emptyText="No hay abonos por vencer."
          >
            {data.subscriptionsDue.map((s) => <_SubscriptionDueRow key={s.id} row={s} />)}
          </_FollowupSectionList>
        </PermissionGuard>

        <_FollowupSectionList
          title="Leads sin próximo paso"
          description="Leads activos sin ningún compromiso nuestro pendiente"
          count={data.leadsWithoutNextStep.length}
          tone="danger"
          emptyText="Todos los leads activos tienen un próximo paso."
        >
          {data.leadsWithoutNextStep.map((l) => <_LeadRow key={l.id} row={l} />)}
        </_FollowupSectionList>
      </div>
    </PermissionGuard>
  );
}
