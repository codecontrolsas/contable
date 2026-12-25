'use client';

import { ClipboardCheck } from 'lucide-react';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

import { _CrmSequencesSection } from './_CrmSequencesSection';
import { _CrmSubscriptionsSection } from './_CrmSubscriptionsSection';

/** Guía de usuario del seguimiento comercial (CRM): ficha del lead, correos, pantalla Seguimiento, secuencias y abonos. */
export function _CrmFollowupGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5" />
          CRM - Seguimiento
        </CardTitle>
        <CardDescription>Qué hablamos, qué quedamos en hacer y qué toca hacer hoy con cada empresa</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <section className="space-y-2">
          <h3 className="font-semibold">La ficha del lead</h3>
          <p>
            Haz clic en el nombre de un lead en <strong>Comercial → Leads</strong>. Ahí ves todo lo que pasó con esa
            empresa y lo que está pendiente.
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Historial</strong>: llamadas, reuniones, correos y avisos del sistema (por ejemplo, cuando se envía un
              presupuesto), del más nuevo al más viejo.
            </li>
            <li>
              <strong>Registrar actividad</strong>: elige el tipo (llamada, reunión, etc.), la fecha, con quién hablaste, un
              resumen y &quot;en qué quedamos&quot;. En el mismo formulario puedes agregar un compromiso.
            </li>
            <li>
              <strong>Compromisos</strong>: lo que <em>nosotros</em> prometimos hacer y lo que <em>ellos</em> prometieron.
              Cada uno tiene fecha. Puedes completarlo con un clic, posponerlo (+1 día, +3 días, +1 semana o elegir fecha),
              editarlo o cancelarlo.
            </li>
            <li>
              <strong>Próximo paso</strong>: es tu compromiso pendiente más cercano. Se muestra arriba y en la tabla de
              leads; en rojo si ya venció. Si el lead no tiene ninguno aparece <strong>Sin próximo paso</strong>: conviene
              cargarle uno.
            </li>
            <li>
              <strong>Contactos</strong>: un lead puede tener varias personas. Una es la <strong>principal</strong> (con
              estrella) y es la que se usa por defecto.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Correos</h3>
          <p>
            Guarda en el sistema los correos que redactas (por ejemplo con ayuda de una IA) para no perderlos. El sistema no
            los envía: los copias y los mandas desde tu programa de correo.
          </p>
          <ol className="list-decimal pl-6 space-y-1 text-muted-foreground">
            <li>
              En la ficha, <strong>+ Correo</strong>: elige el contacto (completa el email), escribe el asunto y pega el
              cuerpo. Puedes indicar &quot;enviar el&quot; una fecha y vincular un presupuesto. Queda <em>Pendiente</em>.
            </li>
            <li>
              Usa <strong>Copiar destinatario / asunto / cuerpo</strong> y pégalos en tu programa de correo.
            </li>
            <li>
              Después de enviarlo, <strong>Marcar como enviado</strong>. El sistema pregunta cuándo hacer seguimiento y
              sugiere 5 días; si aceptas, crea un compromiso nuestro &quot;Seguimiento: asunto&quot;. Puedes omitirlo.
            </li>
            <li>
              Cuando contesten, <strong>Registrar respuesta</strong> (con un resumen opcional). El seguimiento pendiente de ese
              correo se completa solo.
            </li>
            <li>
              Si ya no vas a enviarlo, <strong>Descartar</strong>. Si pasan más de 7 días desde el envío sin respuesta, el
              correo aparece como <strong>sin respuesta</strong> en la pantalla Seguimiento.
            </li>
          </ol>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">La pantalla Seguimiento</h3>
          <p>
            En <strong>Comercial → Seguimiento</strong> ves todo lo pendiente de todas las empresas en un solo lugar:
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li><strong>Vencidos</strong> y <strong>Para hoy</strong>: tus compromisos con fecha pasada o de hoy.</li>
            <li><strong>Próximos 7 días</strong>: lo que vence en la semana.</li>
            <li><strong>Esperando de ellos</strong>: lo que nos prometieron y todavía no llegó; cuando llegue, márcalo como completado.</li>
            <li><strong>Correos por enviar</strong>: los pendientes; los que ya tocaba enviar aparecen primero.</li>
            <li><strong>Correos sin respuesta</strong>: enviados hace más de 7 días sin respuesta registrada.</li>
            <li><strong>Leads sin próximo paso</strong>: leads activos que no tienen nada pendiente de nuestra parte.</li>
            <li>
              <strong>Oportunidades trabadas</strong>: oportunidades abiertas sin próximo paso, con el paso vencido o sin
              movimiento hace 14 días o más; cada fila muestra el motivo y abre el panel de la oportunidad.
            </li>
            <li>
              <strong>Presupuestos sin respuesta</strong>: presupuestos enviados hace más de 7 días que siguen en estado Enviado.
            </li>
            <li>
              <strong>Presupuestos por vencer</strong>: presupuestos enviados cuya fecha de vencimiento cae entre hoy y los
              próximos 7 días.
            </li>
            <li>
              <strong>Abonos por vencer</strong>: abonos de clientes que vencen en los próximos 30 días o ya vencieron con la
              renovación abierta, con el enlace <strong>Ver renovación</strong>.
            </li>
          </ul>
          <p className="text-muted-foreground">
            Cada fila tiene el nombre de la empresa (te lleva a su ficha) y acciones rápidas: completar, posponer, copiar
            el correo o marcarlo como enviado, sin entrar a la ficha.
          </p>
          <Alert>
            <AlertDescription>
              Los leads <strong>descartados</strong>, <strong>inactivos</strong> o eliminados no aparecen en Seguimiento. No se
              pierde nada: si recuperas un lead descartado o reactivas uno inactivo, sus pendientes vuelven a aparecer y en su ficha se
              siguen viendo. Un lead eliminado ya no tiene ficha.
            </AlertDescription>
          </Alert>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Widget en el Dashboard</h3>
          <p>
            El Dashboard muestra la tarjeta <strong>Seguimiento Comercial</strong> con cuatro contadores:{' '}
            <strong>Vencidos</strong>, <strong>Para hoy</strong>, <strong>Correos por enviar</strong> y{' '}
            <strong>Trabadas</strong> (oportunidades abiertas trabadas), y debajo los
            compromisos más urgentes (cada uno te lleva a la ficha de la empresa). El enlace <strong>Ver todo</strong> abre la
            pantalla Seguimiento. La tarjeta solo aparece si tienes acceso a Seguimiento.
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Clientes y conversión</h3>
          <p>
            La ficha de cada cliente tiene la pestaña <strong>Seguimiento</strong>, con el mismo historial, compromisos,
            correos y contactos.
          </p>
          <p className="text-muted-foreground">
            Al <strong>convertir un lead en cliente</strong>, todo pasa al cliente: historial, compromisos, correos, contactos
            y todos los presupuestos del lead. Si abres un lead ya convertido, te lleva directo a la ficha del cliente.
          </p>
        </section>

        <_CrmSequencesSection />

        <_CrmSubscriptionsSection />
      </CardContent>
    </Card>
  );
}
