'use client';

import { BarChart3 } from 'lucide-react';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

function _WhatSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Qué es y dónde está</h3>
      <p>
        En <strong>Reportes → Reportes Comerciales</strong> ves tu acción de ventas (cuánto hiciste) junto a los resultados
        que obtuviste, y qué quedó sin seguimiento. Tú eliges qué indicadores mirar y de qué período.
      </p>
      <p className="text-muted-foreground">
        Hace falta el permiso <strong>Reportes Comerciales</strong>. Cada tarjeta es un número; al tocarla se abre el detalle.
      </p>
    </section>
  );
}

function _PeriodSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Período y comparación</h3>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          El selector de período ofrece <strong>Este mes</strong> (viene elegido), <strong>Mes anterior</strong>,{' '}
          <strong>Este trimestre</strong>, <strong>Este año</strong> y <strong>Rango</strong> (eliges las fechas{' '}
          <em>Desde</em> y <em>Hasta</em>; ambos días se incluyen).
        </li>
        <li>
          En los indicadores de conteo, promedio y porcentaje, el período muestra, junto al número, la diferencia contra el
          período anterior de igual largo: <strong>+3</strong>, <strong>−2</strong> o <strong>=</strong>. Con un rango, se
          compara contra los mismos días inmediatamente anteriores. Los montos y los motivos de pérdida no muestran variación.
        </li>
        <li>
          Una suba no siempre es buena: en <em>Oportunidades perdidas</em>, <em>Renovaciones perdidas</em>,{' '}
          <em>Días para ganar</em> y las <em>acciones por negocio o por lead</em>, bajar es lo mejor, y el color de la
          variación lo tiene en cuenta.
        </li>
        <li>
          Los indicadores de <strong>Sin seguimiento</strong> son una foto de hoy: no dependen del período y no se comparan.
        </li>
      </ul>
    </section>
  );
}

function _BlocksSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Qué muestra cada bloque</h3>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          <strong>Acción</strong>: Presupuestos creados, Presupuestos enviados, Mails enviados, Llamadas, Reuniones, Visitas y
          WhatsApp (cada uno cuenta las actividades de ese tipo que registraste), y además Acciones totales, Compromisos
          cumplidos y Oportunidades creadas.
        </li>
        <li>
          <strong>Sin seguimiento</strong>: Leads sin seguimiento (activos, sin ninguna acción, mail enviado ni compromiso
          cumplido en los últimos 14 días y sin un compromiso nuestro pendiente con fecha de hoy o posterior), Oportunidades trabadas (las mismas del tablero), Compromisos vencidos, Presupuestos
          sin respuesta y Mails sin respuesta (los mismos de la pantalla Seguimiento).
        </li>
        <li>
          <strong>Resultados</strong>: Oportunidades ganadas y perdidas, Monto ganado, Tasa de cierre, Leads convertidos,
          Motivos de pérdida y, para los abonos, Renovaciones ganadas, Renovaciones perdidas y Monto renovado.
        </li>
        <li>
          <strong>Eficiencia</strong>: Acciones por negocio ganado, Acciones por lead convertido y Días para ganar.
        </li>
      </ul>
    </section>
  );
}

function _NumbersSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Cómo leer los números</h3>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          <strong>Los montos van por moneda</strong>: <em>Monto ganado</em> y <em>Monto renovado</em> muestran una línea en pesos
          y otra en dólares. Nunca se suman entre sí.
        </li>
        <li>
          <strong>Monto ganado</strong> usa el mismo monto que ves en el tablero: el del último presupuesto enviado o aceptado de
          la oportunidad y, si no tiene, el monto cargado a mano.
        </li>
        <li>
          <strong>Acciones por negocio ganado</strong> es un promedio de las llamadas, reuniones, visitas, WhatsApp, mails y
          presupuestos enviados de cada negocio ganado, hasta el día en que se ganó. Cuenta{' '}
          <strong>solo las acciones marcadas con esa oportunidad</strong> (el campo <em>Oportunidad</em> al registrarlas):
          lo que cargaste sin marcar no se reparte entre negocios.
        </li>
        <li>
          <strong>Acciones por lead convertido</strong> hace lo mismo pero por lead, con o sin oportunidad. Una misma acción
          puede contar en los dos indicadores porque miden cosas distintas.
        </li>
        <li>
          <strong>Tasa de cierre</strong> va de 0 a 100 % (ganadas sobre ganadas más perdidas). Si no hay base para calcular un
          promedio o una tasa, se muestra <strong>—</strong>; en los demás casos, 0.
        </li>
      </ul>
    </section>
  );
}

function _ChooseSection() {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Elegir indicadores y ver el detalle</h3>
      <ol className="list-decimal pl-6 space-y-1 text-muted-foreground">
        <li>
          Toca <strong>Elegir indicadores</strong>, marca los que quieres ver (están agrupados por bloque) y cierra. Con{' '}
          <strong>Restablecer</strong> vuelves a los indicadores de siempre.
        </li>
        <li>
          La elección se guarda en <strong>este navegador</strong>, para tu empresa: en otra computadora tendrás que volver a
          elegir.
        </li>
        <li>
          Toca una tarjeta para abrir el <strong>detalle</strong>: la lista de registros que componen el número (cada uno con
          enlace a su ficha o panel) y, en los indicadores de período, la tendencia de los últimos 6 meses.
        </li>
      </ol>
      <Alert>
        <AlertDescription>
          En el celular las tarjetas van en una columna y el detalle ocupa toda la pantalla.
        </AlertDescription>
      </Alert>
    </section>
  );
}

/** Guía de usuario de los Reportes Comerciales (CRM Fase 3). */
export function _CrmReportsGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          CRM - Reportes Comerciales
        </CardTitle>
        <CardDescription>Cuánto hiciste, qué quedó sin seguimiento y qué resultados lograste</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <_WhatSection />
        <_PeriodSection />
        <_BlocksSection />
        <_NumbersSection />
        <_ChooseSection />
      </CardContent>
    </Card>
  );
}
