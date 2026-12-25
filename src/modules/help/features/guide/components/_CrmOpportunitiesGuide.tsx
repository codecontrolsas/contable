'use client';

import { FolderKanban } from 'lucide-react';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

function _WhatIsSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Qué es una oportunidad</h3>
      <p>
        Una <strong>oportunidad</strong> es una venta posible con un lead o con un cliente (por ejemplo, &quot;Ampliación de
        la planta&quot;). Una misma empresa puede tener varias a la vez. Cada oportunidad avanza por etapas:
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">Contacto</Badge>
        <span>→</span>
        <Badge variant="outline">Presupuesto enviado</Badge>
        <span>→</span>
        <Badge variant="outline">Negociación</Badge>
        <span>→</span>
        <Badge>Ganado</Badge>
        <span>/</span>
        <Badge variant="destructive">Perdido</Badge>
      </div>
      <Alert>
        <AlertDescription>
          <strong>En negociación</strong> ya no es un estado del lead: ahora es una <strong>etapa de la oportunidad</strong>. Los
          estados del lead son Nuevo, Contactado, Convertido, Descartado e Inactivo.
        </AlertDescription>
      </Alert>
    </section>
  );
}

function _BoardSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">El tablero</h3>
      <p>
        En <strong>Comercial → Oportunidades</strong> ves una columna por etapa. Ganado y Perdido son columnas
        angostas al costado que puedes expandir y muestran lo cerrado en los últimos 30 días.
      </p>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          <strong>Tarjeta</strong>: empresa (con la marca Lead o Cliente), nombre de la oportunidad, próximo paso con la
          marca <strong>Hoy</strong> o <strong>Vencido</strong>, el monto y la fecha estimada de cierre.
        </li>
        <li>
          <strong>Buscar y filtrar</strong>: busca por empresa o por oportunidad, y usa los filtros{' '}
          <strong>Para hoy</strong> y <strong>Trabadas</strong>.
        </li>
        <li>
          <strong>Trabadas</strong>: una oportunidad abierta queda marcada cuando tiene el próximo paso vencido (
          <em>Próximo paso vencido</em>), no tiene ninguno (<em>Sin próximo paso</em>) o pasaron 14 días sin movimiento (
          <em>Sin movimiento hace N días</em>). El motivo se ve en la tarjeta.
        </li>
        <li>
          <strong>Mover de etapa</strong>: en la computadora, arrastra la tarjeta a otra columna. En el celular, las etapas son
          pestañas y el cambio se hace con el selector de la tarjeta o del panel.
        </li>
        <li>
          <strong>Nueva oportunidad</strong>: el botón de arriba te pide elegir un lead o un cliente.
        </li>
      </ul>
    </section>
  );
}

function _PanelSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">El panel de la oportunidad</h3>
      <p>Al tocar una tarjeta se abre un panel lateral con todo lo de esa oportunidad:</p>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>Nombre, empresa (con enlace a su ficha), etapa, monto y fecha de cierre, con los botones Editar y Eliminar.</li>
        <li>
          El <strong>próximo paso</strong>, que puedes completar o posponer.
        </li>
        <li>
          Los botones <strong>Actividad</strong>, <strong>Compromiso</strong> y <strong>Correo</strong>: lo que registres queda
          vinculado a la oportunidad y a la empresa.
        </li>
        <li>
          Los <strong>presupuestos</strong> vinculados, y <strong>Vincular presupuesto</strong> para sumar uno de esa empresa
          que todavía no tenga oportunidad.
        </li>
        <li>El historial de esa oportunidad.</li>
      </ul>
    </section>
  );
}

function _WhereSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Oportunidades en las fichas y en el presupuesto</h3>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          La ficha del lead y la del cliente tienen el panel <strong>Oportunidades</strong>: las abiertas con su etapa y
          próximo paso, el botón <strong>Nueva oportunidad</strong> y las cerradas plegadas. Tocar una abre el mismo panel
          lateral.
        </li>
        <li>
          El historial tiene un selector <strong>Todas / &lt;oportunidad&gt;</strong> para ver solo lo de una oportunidad.
        </li>
        <li>
          Al registrar una actividad, un compromiso o un correo aparece el campo opcional <strong>Oportunidad</strong> (si la
          empresa tiene oportunidades abiertas). Si tiene una sola, viene elegida y puedes quitarla.
        </li>
        <li>
          El formulario de <strong>presupuesto</strong> tiene el campo opcional <strong>Oportunidad</strong> cuando eliges un
          lead o un cliente.
        </li>
      </ul>
    </section>
  );
}

function _AutomationSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Qué hace el sistema solo</h3>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          Al <strong>enviar un presupuesto</strong> vinculado, la oportunidad pasa a <em>Presupuesto enviado</em>.
        </li>
        <li>
          Cuando un presupuesto se <strong>acepta</strong>, la tarjeta avisa &quot;Presupuesto N aceptado — ¿marcar como
          ganada?&quot; con el botón <strong>Marcar ganada</strong>. No se cierra sola: decides tú.
        </li>
        <li>
          Las oportunidades de <strong>renovación</strong> de un abono las crea el sistema 30 días antes del vencimiento (insignia{' '}
          <strong>Renovación</strong>); al ganarlas el abono se extiende un año y al perderlas queda <em>No renovado</em>. Estas oportunidades no se pueden
          eliminar: márcalas como perdidas o da de baja el abono.
        </li>
        <li>
          Al <strong>ganar</strong> o <strong>perder</strong> una oportunidad se detienen sus secuencias de seguimiento.
        </li>
        <li>
          Al <strong>ganar</strong> una oportunidad de un lead, el sistema ofrece <strong>convertirlo en cliente</strong>.
        </li>
        <li>
          Al <strong>perder</strong> una oportunidad (soltarla en Perdido), te pide el <strong>motivo</strong>: Precio,
          Competencia, Sin presupuesto del cliente, No respondió u Otro.
        </li>
      </ul>
    </section>
  );
}

/** Guía de usuario de las oportunidades comerciales (CRM Fase 2). */
export function _CrmOpportunitiesGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FolderKanban className="h-5 w-5" />
          CRM - Oportunidades
        </CardTitle>
        <CardDescription>Las ventas en curso, etapa por etapa, y lo que está trabado</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <_WhatIsSection />
        <_BoardSection />
        <_PanelSection />
        <_WhereSection />
        <_AutomationSection />
      </CardContent>
    </Card>
  );
}
