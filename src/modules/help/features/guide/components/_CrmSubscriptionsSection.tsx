'use client';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';

/** Abonos de clientes y renovaciones (CRM Fase 3). */
export function _CrmSubscriptionsSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Abonos y renovaciones</h3>
      <p>
        Un <strong>abono</strong> es un servicio anual de un cliente (por ejemplo, el mantenimiento). El sistema te avisa antes
        de que venza para que no se te pase la renovación. <strong>No factura</strong>: la factura la sigues haciendo como
        siempre.
      </p>
      <ol className="list-decimal pl-6 space-y-1 text-muted-foreground">
        <li>
          Abre la ficha del cliente y entra a la pestaña <strong>Abonos</strong> (hace falta el permiso <em>Abonos</em>). Con{' '}
          <strong>Nuevo abono</strong> cargas nombre, monto, moneda, inicio, vencimiento y notas. Los abonos que ya tienes
          vigentes se cargan una sola vez.
        </li>
        <li>
          <strong>30 días antes del vencimiento</strong> (en cuanto abres el tablero, Seguimiento o la ficha del cliente dentro de ese plazo) el sistema crea una oportunidad{' '}
          <em>Renovación — nombre del abono año</em> en la etapa Contacto, con el monto y la moneda del abono, y arranca la
          secuencia de renovación. Se ve en el tablero con la insignia <strong>Renovación</strong>. Si cargas un abono que ya
          está dentro de esos 30 días, se crea en ese momento. Nunca se crean dos renovaciones para el mismo vencimiento.
        </li>
        <li>
          En <strong>Comercial → Seguimiento</strong>, la sección <strong>Abonos por vencer</strong> lista los que vencen en los
          próximos 30 días o ya vencieron con la renovación abierta, con el enlace <strong>Ver renovación</strong>.
        </li>
        <li>
          Si <strong>ganas</strong> la oportunidad, el abono se extiende un año desde su vencimiento anterior (si aun así
          quedara en el pasado, se suman los años necesarios hasta pasar hoy), con el monto y la moneda de la oportunidad, y
          queda <em>Vigente</em>. Queda anotado en el historial del cliente.
        </li>
        <li>
          Si la <strong>pierdes</strong>, el abono queda <em>No renovado</em> (el motivo queda en la oportunidad).
        </li>
      </ol>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          Estados: <strong>Vigente</strong>, <strong>No renovado</strong> y <strong>Dado de baja</strong>. Un abono vencido cuya
          renovación sigue abierta se ve como <em>Vencido — en renovación</em>.
        </li>
        <li>
          <strong>Editar</strong> un abono solo cambia sus datos y nunca lo reactiva. Si cambias el vencimiento y ya hay una
          renovación abierta, se actualiza esa misma oportunidad (el monto de la oportunidad no se toca: es lo que se negocia).
        </li>
        <li>
          Para volver a activar un abono <em>No renovado</em> o <em>Dado de baja</em> usa el botón <strong>Reactivar</strong>: te
          pide el <strong>nuevo vencimiento</strong>, que tiene que ser posterior al que tenía. Si el abono vuelve a estar dentro de los 30 días, se crea su renovación con su secuencia.
        </li>
        <li>
          <strong>Dar de baja</strong> conserva la historia, detiene las secuencias del abono y cierra su renovación abierta
          como perdida (motivo <em>Otro</em>). <strong>Eliminar</strong> solo se puede si el abono nunca tuvo una renovación.
          La oportunidad de renovación de un abono no se puede eliminar: márcala como perdida o da de baja el abono.
        </li>
        <li>Volver a abrir una renovación cerrada no deshace lo que pasó con el abono: si hace falta, edítalo a mano.</li>
      </ul>
      <Alert>
        <AlertDescription>
          En <strong>Reportes → Reportes Comerciales</strong> están los indicadores <em>Renovaciones ganadas</em>,{' '}
          <em>Renovaciones perdidas</em> y <em>Monto renovado</em>.
        </AlertDescription>
      </Alert>
    </section>
  );
}
