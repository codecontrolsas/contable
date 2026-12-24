'use client';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';

/** Secuencias de seguimiento (CRM Fase 3): qué son, las de entrada, cómo se arrancan y detienen. */
export function _CrmSequencesSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Secuencias de seguimiento</h3>
      <p>
        Una <strong>secuencia</strong> es una rutina de pasos (llamar, WhatsApp, mail, reunión o recordatorio) que el sistema
        convierte en compromisos <em>de a uno</em>: cuando completas un paso, aparece el siguiente con su fecha. Así nunca se
        te apila una pila de pendientes vencidos.
      </p>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          Cada compromiso de una secuencia se ve como <em>Llamar: Confirmar que recibió el presupuesto</em> y lleva una etiqueta
          con el nombre y el paso, por ejemplo <em>Presupuesto enviado 2/3</em>, en Seguimiento, en el tablero, en las fichas
          y en el panel de la oportunidad.
        </li>
        <li>
          Al completar un paso, el aviso dice <em>Compromiso cumplido · próximo paso: …</em> con la acción y la fecha. La fecha
          del paso siguiente cuenta desde el día en que completaste el anterior. Posponer o editar un compromiso no cambia la
          secuencia; si cancelas o borras el paso actual, la secuencia se detiene.
        </li>
        <li>
          En la ficha del lead o del cliente y en el panel de la oportunidad, el botón <strong>Iniciar secuencia</strong> te
          deja elegir una secuencia manual. Mientras está en curso ves el aviso{' '}
          <em>Secuencia … · paso N de M</em> con el botón <strong>Detener</strong>.
        </li>
        <li>
          La misma secuencia no puede estar dos veces en curso para el mismo lead, cliente, oportunidad, presupuesto o abono
          (por ejemplo, reenviar un presupuesto no arranca otra). Si en un mismo negocio envías dos presupuestos, corren dos
          secuencias <em>Presupuesto enviado</em>, una por presupuesto.
        </li>
        <li>
          En la renovación de un abono, ningún paso cae antes de hoy: si el vencimiento está cerca, los pasos que ya quedaron
          atrás se piden para hoy.
        </li>
      </ul>

      <h4 className="font-medium">Las que vienen armadas</h4>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          <strong>Presupuesto enviado</strong> (arranca sola al enviar un presupuesto): llamar a los 3 días para confirmar que lo
          recibió, WhatsApp 4 días después para consultar si tiene dudas y llamar 7 días después para cerrar o conocer el
          motivo.
        </li>
        <li>
          <strong>Lead nuevo</strong> (no arranca sola, la inicias tú): llamada de presentación el mismo día, mail con
          información a los 2 días y llamar para seguir 5 días después.
        </li>
        <li>
          <strong>Renovación de abono</strong> (arranca sola con cada renovación): recordatorio a 30 días del vencimiento para
          avisar al cliente, mail con la propuesta y el nuevo precio a 15 días y llamada para confirmar a 5 días.
        </li>
      </ul>

      <h4 className="font-medium">Cuándo se detienen solas</h4>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>El presupuesto se acepta, se rechaza o vence.</li>
        <li>La oportunidad se gana o se pierde.</li>
        <li>El lead se rechaza, o se convierte en cliente (las secuencias de lead nuevo; el resto pasa al cliente).</li>
        <li>El abono se renueva, queda no renovado o se da de baja.</li>
        <li>Tú la detienes con <strong>Detener</strong>: el compromiso pendiente de ese paso se cancela.</li>
      </ul>

      <h4 className="font-medium">Configurarlas</h4>
      <p>
        En <strong>Configuración → Comercial → Secuencias de seguimiento</strong> (hace falta permiso de edición de
        Seguimiento) ves la lista con disparador, cantidad de pasos, si es <em>Automática</em> y si está <em>Activa</em>. Con{' '}
        <strong>Nueva secuencia</strong> eliges nombre, disparador (<em>Manual</em>, <em>Presupuesto enviado</em>,{' '}
        <em>Lead nuevo</em> o <em>Renovación de abono</em>), si arranca sola y los pasos (1 a 10, que puedes subir o bajar), cada
        uno con acción, descripción y días. En la renovación los días son <em>antes del vencimiento</em>.
      </p>
      <Alert>
        <AlertDescription>
          Puede haber <strong>una sola secuencia automática por disparador</strong>. Si intentas activar una segunda, el
          sistema avisa: <em>Ya hay una secuencia automática para ese disparador</em>. Al eliminar una secuencia, las que
          estaban en curso se detienen; su historial se conserva y las secuencias que vienen armadas no vuelven a crearse.
        </AlertDescription>
      </Alert>
    </section>
  );
}
