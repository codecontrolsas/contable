# CRM Fase 3 — Reportes comerciales, secuencias, abonos y orden del sidebar

Fecha: 2026-12-24 · Rama: `feat/crm-fase-3` (sale de `feat/crm-fase-2`; el PR contra `dev` se abre cuando se mergee el PR #62 de la Fase 2) · Fases anteriores: `docs/superpowers/specs/2026-12-23-crm-fase-1-design.md`, `docs/superpowers/specs/2026-12-24-crm-fase-2-design.md`

## Intención

Con el seguimiento (Fase 1) y las oportunidades (Fase 2) andando, el usuario quiere tres cosas:

1. **Ver acción de ventas contra resultados obtenidos**, eligiendo qué mirar: cuántas propuestas generó en el mes, cuántos mails mandó, qué leads o acciones quedaron sin seguimiento y cuántas acciones le cuesta una conversión.
2. **Secuencias**: hoy no tiene una rutina de seguimiento; delegó en el diseño proponer y decidir cómo funcionan (todo lo de la Parte 3 es propuesta aprobada).
3. **Renovaciones**: sus clientes tienen **abonos de mantenimiento anuales**; quiere que el sistema avise. La facturación del abono la sigue haciendo como hasta ahora (más adelante se automatizará, no en esta fase).

Además pidió **ordenar el sidebar** según `Orden del sidebar-contable.md` (Parte 1).

Usuario único (como en las fases anteriores): no hay "por vendedor".

## Objetivos

- Parte 1 — Sidebar del espacio Gestión reordenado como se acordó.
- Parte 2 — Pantalla **Reportes Comerciales** con catálogo de indicadores elegibles, período con comparación y detalle por indicador.
- Parte 3 — **Secuencias de seguimiento**: plantillas de pasos que crean los compromisos de a uno.
- Parte 4 — **Abonos** de clientes con aviso de renovación como oportunidad + secuencia.

## No objetivos

- Facturar abonos (ni mensual ni anual). Se factura como hasta ahora.
- Constructor libre de reportes (opción B descartada), exportar a Excel/PDF, gráficos más allá de la tendencia por mes del detalle.
- Envío de mails, notificaciones, tareas programadas (cron), IA, varios usuarios (siguen fuera como en las fases anteriores).
- Campo "origen del lead" (no existe; no se agrega en esta fase).
- Cambiar rutas o permisos de páginas existentes al reordenar el sidebar.

## Anti-objetivos (sería un fracaso aunque funcione)

- Números que cambian de significado de una vez a otra o que suman pesos con dólares.
- Que una secuencia llene Seguimiento de compromisos vencidos repetidos o duplique recordatorios del mismo hecho.
- Que se creen dos oportunidades de renovación para el mismo vencimiento de un abono.
- Que el sidebar nuevo esconda una página que hoy se ve (todo lo que hoy aparece tiene que seguir apareciendo en algún lugar).

## Restricciones

- Convenciones del repo y de las Fases 1–2: `ActionResult`/`UserFacingError`, `checkPermission` al inicio de cada export `'use server'`, `import 'server-only'` en helpers internos, client components con prefijo `_` y < 200 líneas que solo importan `'use server'`, módulos puros y tipos; Decimal → `Number()`; módulos no se importan entre sí (lo compartido va a `src/shared`).
- Fechas por día argentino con `todayKey`/`dateKey`/`addDaysKey`/`dateFromKey` de `src/shared/lib/followup`. Campos de fecha nuevos sin hora → `@db.Date`. Ojo: `Quote.issueDate`/`expirationDate`, `createdAt`, `closedAt`, `sentAt`, `occurredAt` son timestamps → día con `todayKey(fecha)`.
- **Sin cron**: todo lo "automático" ocurre al pasar algo (una acción del usuario) o al leer (como `checkExpiredQuotes`), y tiene que ser idempotente.
- Visibilidad: leads REJECTED / INACTIVE / eliminados no cuentan en "sin seguimiento" ni aparecen en listas (regla `visibleFollowupWhere`), igual que en las Fases 1–2.
- Montos: siempre separados por moneda (ARS / USD), nunca sumados entre sí.
- Base local para desarrollo: `contable_ai`. Migraciones a mano si hacen falta pasos de datos, todo dentro de una transacción.
- Guía de usuario (`src/modules/help/...`) y `docs/` actualizadas; permisos nuevos registrados en constantes, `PERMISSION_MODULE_MAP` y migración que copie permisos de un módulo existente (patrón de las fases anteriores).

## Enfoques considerados

**Reportes** (el usuario quiere "decidir qué mirar y que se arme el reporte"):

| Opción | A favor | En contra | Decisión |
|---|---|---|---|
| A. Catálogo de indicadores elegibles + período + detalle por indicador | Definición fija de cada número; entra "acciones por conversión" y "sin seguimiento"; el detalle da casi todo lo del constructor | Un indicador nuevo requiere programarlo | **Elegido por el usuario** |
| B. Constructor libre (qué contar × filtros × agrupar) | Máxima flexibilidad | Lo cruzado (acciones por conversión, sin seguimiento) no entra en un conteo; fácil armar números engañosos; mucho más trabajo | Descartado |
| C. Reporte fijo con filtro de fechas | Lo más barato | No deja elegir qué mirar | Descartado |

**Secuencias** (decisión delegada al diseño):

| Opción | A favor | En contra | Decisión |
|---|---|---|---|
| 1. Un paso por vez: al completar un paso se crea el siguiente, con fecha desde ese día | Nunca se apilan vencidos; cada paso es el "próximo paso" de siempre | La fecha final no se conoce de entrada | **Elegido** |
| 2. Crear todos los pasos al arrancar | Se ve todo el plan | Si el cliente responde, queda una pila de pendientes para cancelar; se apilan vencidos | Descartado |
| 3. Solo sugerir el siguiente paso al completar uno (sin plantillas) | Casi nada que construir | No es una secuencia; no sirve para renovaciones | Descartado |

**Renovaciones**:

| Opción | A favor | En contra | Decisión |
|---|---|---|---|
| a. Abono en la ficha del cliente; a 30 días del vencimiento se crea una oportunidad de renovación + secuencia | Reusa tablero, panel, presupuestos y reportes; ganada/perdida actualiza el abono | Hay que cargar los abonos vigentes una vez | **Elegido** |
| b. Solo una lista "abonos por vencer" en Seguimiento | Más simple | No hay forma de registrar el resultado ni medir renovaciones | Descartado (la lista igual se agrega como complemento) |
| c. Abono con facturación recurrente | Automatiza la factura | El usuario no lo quiere ahora; es otro proyecto | Fuera de alcance |

---

## Parte 1 — Orden del sidebar (espacio Gestión)

Archivo: `src/shared/components/layout/_AppSidebar.tsx` (`navMain` y `getNavConfig`). Solo cambia la estructura del menú; `href` y `module` de cada ítem quedan iguales.

Hoy `navMain` tiene: Dashboard, Empleados, Equipos, Documentos, Contabilidad, **Comercial** (subgrupos Ventas / Compras / Tesorería), Almacenes. Queda:

```
Dashboard
Ventas       → Clientes · Remitos de Entrega · Facturas de Venta
Compras      → Proveedores · Órdenes de Compra · Facturas de Compra · Remitos de Recepción · Gastos
Tesorería    → igual que hoy (mismos ítems, mismo orden)
Comercial    → Leads · Seguimiento · Contactos · Cotizaciones · Oportunidades
Almacenes    → igual que hoy
Empleados · Equipos · Documentos   (sin cambios, debajo de Almacenes — decisión de diseño)
Contabilidad (sin cambios; pertenece al espacio Contable)
─────────
Configuración → lo que hoy es "Empresa" (Administración, General, RRHH, Equipos, Almacenes, Comercial, Contabilidad)
                · en su subgrupo Comercial se agregan Puntos de Venta y ARCA (y "Secuencias de seguimiento", Parte 3)
Reportes      → Reportes de Ventas · Informes Impositivos · Reportes de Compras · Reportes Comerciales (Parte 2)
```

- "Cotizaciones" es el ítem que hoy se llama así (presupuestos, `/dashboard/commercial/quotes` o la ruta actual).
- Ventas, Compras, Tesorería, Comercial, Almacenes, Reportes pasan a ser grupos de primer nivel (dejan de ser subgrupos de "Comercial").
- El bloque "Empresa" se renombra **Configuración**. El ítem deshabilitado "Sistema → Configuración" se elimina.
- **Reportes** va en el bloque inferior, después de Configuración, como pidió el usuario. Se le aplica el mismo filtrado de permisos / industria / módulos activos / espacio que al resto.
- Íconos: el builder elige íconos de lucide coherentes con los actuales.
- Las tres capas de filtrado (RBAC → industria → módulos activos) y el filtrado por espacio siguen funcionando: un grupo sin ítems visibles no se muestra.
- **Espacio**: `getWorkspaceForModule` asigna al espacio Contable solo los módulos `accounting*`; todos los grupos movidos (Ventas, Compras, Tesorería, Comercial, Almacenes, Reportes y los ítems nuevos de Configuración) usan módulos `commercial*` o `null`, así que quedan en **Gestión**, como hoy. No se cambia ningún `module`.
- **Verificación**: un test (o chequeo en el plan) que compare el conjunto de `href` del menú antes y después: tiene que ser el mismo, más "Reportes Comerciales" y "Secuencias de seguimiento", menos el ítem deshabilitado de Sistema.
- El pedido original del usuario (archivo fuera del repo) está transcripto completo en el árbol de arriba; "Opertunidades" = Oportunidades.

## Parte 2 — Reportes Comerciales

Ruta: `/dashboard/company/commercial/crm-reports` (junto a las demás rutas del CRM). Ítem "Reportes Comerciales" en el grupo Reportes del sidebar. Permiso nuevo `commercial.crm-reports` (label "Reportes Comerciales"; la migración copia los permisos de `commercial.opportunities`; solo usa `view`).

### Pantalla

```
Reportes Comerciales            [Este mes ▾]  vs mes anterior   [Elegir indicadores]
ACCIÓN        Presupuestos enviados 12 (+3) · Mails enviados 18 · Llamadas 25 …
SIN SEGUIMIENTO  Leads 5 · Oportunidades trabadas 2 · Compromisos vencidos 3 …
RESULTADOS    Ganadas 3 · Perdidas 2 · Monto ganado $ 4.200.000 / US$ 1.500 · Leads convertidos 2
EFICIENCIA    9 acciones por negocio ganado (promedio)
```

- **Período**: Este mes (por defecto), Mes anterior, Este trimestre, Este año, Rango (desde/hasta). Días argentinos, extremos inclusive.
- **Comparación**: cada indicador de período muestra la diferencia contra el período anterior de igual largo (mes anterior, trimestre anterior, etc.; para un rango, el rango inmediatamente anterior con la misma cantidad de días). Los de "Sin seguimiento" son una foto de hoy: no comparan y no dependen del período.
- **Elegir indicadores**: diálogo con los indicadores agrupados por bloque, con casillas. La elección se guarda por empresa en el navegador (`localStorage`, mismo mecanismo que `useDashboardPreferences`). Por defecto, todos los marcados con ★ abajo.
- **Detalle**: tocar un indicador abre un panel lateral con (a) la lista de registros que lo componen, cada uno con enlace a su ficha/panel, y (b) para indicadores de período, la tendencia de los últimos 6 meses (barras por mes). Para monto ganado, la lista agrupa por moneda.
- Mobile: tarjetas en una columna; el detalle es un Sheet a pantalla completa.
- Sin datos en un indicador: muestra 0 (o "—" en promedios/tasas sin base), nunca error.

### Catálogo de indicadores (definiciones exactas)

"Acción manual" = `CrmActivity` de tipo CALL, MEETING, VISIT, WHATSAPP o EMAIL (no NOTE ni SYSTEM). "En el período" = el día argentino del timestamp indicado cae dentro del período.

**Acción** (de período)
- ★ Presupuestos creados — `Quote.createdAt` en el período.
- ★ Presupuestos enviados — presupuestos distintos con un evento SYSTEM `QUOTE_SENT` (`occurredAt`) en el período.
- ★ Mails enviados — `CrmEmail` con `sentAt` en el período.
- ★ Llamadas · Reuniones · Visitas · WhatsApp — un indicador cada uno: acciones manuales de ese tipo con `occurredAt` en el período.
- Acciones totales — suma de: acciones manuales + mails enviados + presupuestos enviados del período.
- Compromisos cumplidos — `CrmCommitment` party US con `completedAt` en el período.
- Oportunidades creadas — `CrmOpportunity.createdAt` en el período.

**Sin seguimiento** (foto de hoy)
- ★ Leads sin seguimiento — leads visibles en estado activo (`ACTIVE_LEAD_STATUSES`) sin acción manual, mail enviado ni compromiso cumplido en los últimos `OPPORTUNITY_STALLED_DAYS` (14) días y sin compromiso US pendiente con fecha futura u hoy.
- ★ Oportunidades trabadas — misma regla y fuente que "Trabadas" del tablero (Fase 2).
- ★ Compromisos vencidos — US, PENDING, `dueDate` < hoy, de empresas visibles.
- Presupuestos sin respuesta — mismo conteo que la sección de Seguimiento (Fase 2).
- Mails sin respuesta — mismo conteo que la sección de Seguimiento (Fase 1).

**Resultados** (de período)
- ★ Oportunidades ganadas / ★ perdidas — `closedAt` en el período y etapa WON / LOST.
- ★ Monto ganado — suma de `amount` de las ganadas del período, **por moneda**.
- Tasa de cierre — ganadas / (ganadas + perdidas) del período; "—" si no hay ninguna.
- ★ Leads convertidos — `Lead.convertedAt` en el período.
- Motivos de pérdida — perdidas del período agrupadas por `lossReason` (el detalle muestra cada motivo con su cantidad).
- Renovaciones ganadas / perdidas / monto renovado (por moneda) — como las anteriores, solo oportunidades de renovación (Parte 4).

**Eficiencia** (de período)
- ★ Acciones por negocio ganado — promedio, sobre las oportunidades ganadas del período, de: acciones manuales + mails enviados + presupuestos enviados **vinculados a esa oportunidad** (`opportunityId`), con fecha hasta su `closedAt`. Solo cuentan las acciones etiquetadas con la oportunidad (la Fase 2 la preselecciona cuando hay una sola abierta); las acciones de la empresa sin etiqueta no se reparten entre negocios — decisión de diseño, para que el número no dependa de adivinar a qué negocio pertenecía algo. El detalle lista cada oportunidad con su número.
- Acciones por lead convertido — promedio, sobre los leads convertidos del período, de las mismas acciones de ese lead (por `leadId`, con o sin oportunidad) hasta `convertedAt`. Es un indicador aparte: una misma acción puede contar en este y en "por negocio ganado", porque miden cosas distintas (llegar a cliente vs cerrar un negocio).
- Días para ganar — promedio de días (argentinos) entre `createdAt` y `closedAt` de las ganadas del período.

Las reglas de cálculo viven en `src/shared/lib/followup/` como funciones puras con tests (períodos, comparación, promedios, separación por moneda) y una capa `*.server.ts` que trae los datos con `select` mínimos.

## Parte 3 — Secuencias de seguimiento

### Modelo (nombres orientativos)

- **`CrmSequence`**: `name`, `trigger` (`MANUAL` | `QUOTE_SENT` | `LEAD_CREATED` | `RENEWAL`), `autoStart` (bool; para triggers ≠ MANUAL), `isActive`, `companyId`, timestamps.
- **`CrmSequenceStep`**: `sequenceId`, `order` (1..n), `action` (`CALL` | `WHATSAPP` | `EMAIL` | `MEETING` | `REMINDER`), `description`, `offsetDays` (entero ≥ 0). En secuencias de trigger RENEWAL, `offsetDays` significa **días antes del vencimiento del abono**.
- **`CrmSequenceRun`**: `sequenceId`, `status` (`ACTIVE` | `COMPLETED` | `STOPPED`), `stopReason` (texto corto o enum: manual, oportunidad ganada/perdida, presupuesto aceptado/rechazado/vencido, lead rechazado/convertido), `currentStep`, `startedAt`, `endedAt`, vínculos `leadId` / `contractorId` / `opportunityId` / `quoteId` / `subscriptionId` (opcionales, SetNull), `companyId`.
- **`CrmCommitment`** suma `sequenceRunId` (SetNull) y `sequenceStep` (int).
- `CrmSystemEvent` suma `SEQUENCE_STARTED`, `SEQUENCE_COMPLETED`, `SEQUENCE_STOPPED` (con motivo en el resumen).

### Comportamiento

- **Arrancar** una secuencia sobre un objetivo (lead, cliente, oportunidad; o un presupuesto/abono si la dispara eso): crea el run y el compromiso del paso 1: party US, descripción = "{acción}: {descripción del paso}", `dueDate` = hoy + `offsetDays` del paso 1, mismos vínculos que el run (lead/cliente/oportunidad). Registra SEQUENCE_STARTED.
- **Completar** un compromiso que pertenece a un run ACTIVE y es su paso actual: crea el compromiso del paso siguiente con `dueDate` = día de completado + `offsetDays` del siguiente paso. Si era el último paso, el run pasa a COMPLETED (SEQUENCE_COMPLETED). En secuencias RENEWAL la fecha es `vencimiento − offsetDays`; si esa fecha ya pasó, hoy.
- Completar un compromiso hoy es una acción directa (sin diálogo de "próximo seguimiento"), así que no hay sugerencia que duplicar: el aviso de éxito dice "Compromiso cumplido · próximo paso: {acción} el {fecha}" cuando se crea el siguiente.
- **Posponer** o editar el compromiso no afecta al run. **Cancelar o borrar** el compromiso del paso actual detiene el run (motivo manual).
- **Detener** (botón): run STOPPED, el compromiso pendiente del paso actual pasa a CANCELLED. Registra SEQUENCE_STOPPED.
- **Se detiene solo** (mismo efecto que Detener, dentro de la misma transacción del hecho que lo causa):
  - la oportunidad del run se gana o se pierde;
  - el presupuesto del run (trigger QUOTE_SENT) pasa a ACCEPTED, REJECTED o EXPIRED;
  - el lead del run pasa a REJECTED, o se convierte (solo runs de trigger LEAD_CREATED; el resto se transfiere al cliente con la transferencia de la Fase 1);
  - el abono del run se renueva o queda no renovado.
- **Conversión de lead** (decisión de diseño): los runs que no se detienen reciben `contractorId` del cliente en la misma transferencia de la Fase 1 (conservan `leadId`), igual que compromisos y oportunidades. La regla de "sin duplicados" se controla solo al arrancar; un run transferido no se fusiona con otro.
- **Sin duplicados**: no puede haber dos runs ACTIVE de la misma secuencia para el mismo objetivo (presupuesto para QUOTE_SENT, abono para RENEWAL, lead/cliente/oportunidad para MANUAL/LEAD_CREATED). Reenviar un presupuesto no arranca otra.
- **Disparadores automáticos** (solo si la secuencia tiene `isActive` y `autoStart`):
  - QUOTE_SENT: cuando un presupuesto pasa a SENT (mismo punto donde hoy se registra el evento QUOTE_SENT). Vincula el presupuesto, su lead/cliente y su oportunidad si tiene. Si en ese flujo hoy se sugiere crear un compromiso de seguimiento, no se sugiere cuando arranca la secuencia (para no duplicar).
  - LEAD_CREATED: al crear un lead.
  - RENEWAL: al crear la oportunidad de renovación (Parte 4).
- Si se elige una secuencia con varios disparadores del mismo tipo activos, arranca solo la primera por nombre (o se impide tener dos con autoStart para el mismo trigger — el builder elige y lo documenta).

### Secuencias de entrada (se siembran por empresa en la migración; editables)

1. **Presupuesto enviado** — trigger QUOTE_SENT, autoStart sí:
   1. CALL, día 3: "Confirmar que recibió el presupuesto"
   2. WHATSAPP, +4: "Consultar si tiene dudas"
   3. CALL, +7: "Cerrar o conocer el motivo"
2. **Lead nuevo** — trigger LEAD_CREATED, autoStart **no** (se arranca a mano):
   1. CALL, día 0: "Llamada de presentación"
   2. EMAIL, +2: "Enviar información"
   3. CALL, +5: "Llamar para seguir"
3. **Renovación de abono** — trigger RENEWAL, autoStart sí (días antes del vencimiento):
   1. REMINDER, 30: "Avisar al cliente que se acerca la renovación"
   2. EMAIL, 15: "Enviar propuesta/presupuesto con el nuevo precio"
   3. CALL, 5: "Confirmar la renovación"

Empresas creadas después de la migración: las secuencias de entrada se crean la primera vez que se lee la lista de secuencias de esa empresa si no tiene ninguna (idempotente).

### Pantallas

- **Configuración → Comercial → Secuencias de seguimiento**: lista (nombre, disparador, automática sí/no, activa), crear/editar (nombre, disparador, automática, pasos ordenables con acción, descripción y días), activar/desactivar, eliminar (si tiene runs activos, se detienen).
- **Ficha de lead/cliente y panel de la oportunidad**: botón "Iniciar secuencia" (elige entre las activas de trigger MANUAL o LEAD_CREATED) y, si hay runs activos, un aviso "Secuencia {nombre} · paso {n} de {total} · Detener".
- **Compromisos** que vienen de una secuencia muestran una etiqueta "{nombre} {n}/{total}" en Seguimiento, el tablero (próximo paso) y las fichas.
- Permisos: arrancar/detener con `commercial.followup` create/update; pantalla de configuración con `commercial.followup` update (no se crea permiso nuevo para secuencias).

## Parte 4 — Abonos y renovaciones

### Modelo (nombres orientativos)

- **`CrmSubscription`** ("Abono"): `contractorId` (obligatorio; los abonos son de clientes), `name`, `amount` Decimal(12,2), `currency`, `startDate` @db.Date, `endDate` @db.Date (vencimiento), `status` (`ACTIVE` | `NOT_RENEWED` | `CANCELLED`), `notes`, `companyId`, `createdBy`, timestamps.
- **`CrmOpportunity`** suma `subscriptionId` (SetNull) y `renewalOfEndDate` @db.Date (el vencimiento que esta oportunidad renueva), con índice único `(subscriptionId, renewalOfEndDate)` para que nunca haya dos renovaciones del mismo vencimiento.
- Constante `RENEWAL_NOTICE_DAYS = 30`.
- `CrmSystemEvent` suma `SUBSCRIPTION_RENEWED` y `SUBSCRIPTION_NOT_RENEWED`.

### Comportamiento

- **Crear la oportunidad de renovación** (`ensureRenewalOpportunities(companyId)`, idempotente): para cada abono ACTIVE con `endDate` ≤ hoy + 30 y sin oportunidad con su `(subscriptionId, endDate)`, crea una oportunidad "Renovación — {nombre del abono} {año del nuevo período}", etapa CONTACT, `amount`/`currency` del abono, `expectedCloseDate` = `endDate`, del cliente del abono, y arranca la secuencia RENEWAL si corresponde. Registra OPPORTUNITY_CREATED. Se llama al cargar el tablero, Seguimiento, el widget del dashboard y la ficha del cliente (igual que `checkExpiredQuotes`). Una carrera entre dos llamadas la resuelve el índice único (la segunda se ignora).
- Al **cargar o editar** un abono que ya está dentro de la ventana, la oportunidad se crea en ese momento.
- **Ganada** la oportunidad de renovación: el abono pasa a `startDate` = `endDate` anterior, `endDate` = `endDate` anterior + 1 año (se respeta el aniversario aunque se renueve tarde; si aun así quedara antes de hoy, se suman años hasta que quede ≥ hoy — decisión de diseño), `amount`/`currency` = los de la oportunidad (que toman el presupuesto vinculado si lo hay), `status` ACTIVE. Registra SUBSCRIPTION_RENEWED en el historial del cliente. Mismo paso transaccional que el cambio de etapa.
- **Perdida**: el abono pasa a NOT_RENEWED (el motivo queda en la oportunidad, como cualquier pérdida). Registra SUBSCRIPTION_NOT_RENEWED.
- Volver a abrir una oportunidad de renovación cerrada no deshace el abono (el usuario lo edita a mano si hace falta).
- **Editar un abono con renovación abierta** (decisión de diseño): si cambia `endDate`, se actualizan `renewalOfEndDate` y `expectedCloseDate` de esa misma oportunidad abierta (nunca se crea una segunda); si cambia el monto, la oportunidad no se toca (el monto de la renovación es lo que se negocia). Si la nueva fecha queda fuera de la ventana, la oportunidad sigue abierta igual.
- **Reactivar** un abono NOT_RENEWED o CANCELLED exige una `endDate` posterior a la que tenía; desde ahí aplica la ventana normal.
- **Vencido sin resolver** (`endDate` < hoy y la renovación sigue abierta): el abono se muestra "Vencido — en renovación"; nada automático.
- Las oportunidades de renovación llevan una etiqueta "Renovación" en la tarjeta y el panel; por lo demás son oportunidades normales (tablero, panel, presupuestos, reportes).

### Pantallas

- **Ficha del cliente**: sección "Abonos" con la lista (nombre, monto, vence, estado, enlace a la renovación abierta) y alta/edición/baja. Baja = CANCELLED (se conserva la historia); detiene runs activos del abono. Eliminar físicamente solo si nunca tuvo renovación.
- **Seguimiento**: sección "Abonos por vencer" (ACTIVE con `endDate` dentro de los próximos 30 días o vencidos con renovación abierta), con enlace a la oportunidad de renovación.
- **Reportes**: indicadores de renovaciones de la Parte 2.
- No hay ítem de sidebar para abonos (se llega por la ficha del cliente y Seguimiento).
- Permiso nuevo `commercial.subscriptions` (label "Abonos"; la migración copia los permisos de `commercial.clients`).

## Permisos (resumen)

| Qué | Permiso |
|---|---|
| Ver Reportes Comerciales | `commercial.crm-reports` view (nuevo) |
| Ver/crear/editar/dar de baja abonos | `commercial.subscriptions` view/create/update/delete (nuevo) |
| Arrancar/detener secuencias | `commercial.followup` create/update |
| Configurar secuencias | `commercial.followup` update |
| La oportunidad de renovación | como cualquier oportunidad (`commercial.opportunities`) |

Las tres capas (action, page, client) como en las fases anteriores. La creación automática de renovaciones no exige permiso de oportunidades al usuario que abre la pantalla (es un efecto del sistema, como `checkExpiredQuotes`).

## Pruebas y verificación

- Vitest para las reglas puras: períodos y comparación, cada indicador (incluidos bordes de medianoche argentina y separación por moneda), acciones por negocio ganado, siguiente paso de una secuencia (normal y RENEWAL con fecha pasada), condiciones de detención, ventana de renovación e idempotencia, renovación ganada/perdida.
- Tests de actions con los mocks del repo (como en las Fases 1–2).
- Recorrido manual con Playwright contra `contable_ai`: sidebar nuevo, reportes con cambio de período y detalle, enviar un presupuesto → arranca la secuencia y al completar se crea el paso 2, ganar la oportunidad → se detiene, cargar un abono que vence en 20 días → aparece la renovación en el tablero, ganarla → el abono se extiende un año.

## Lo que queda al builder

- Nombres exactos de modelos, enums y archivos (siguiendo las convenciones de las fases anteriores).
- Íconos del sidebar y diseño visual de las tarjetas de indicadores (shadcn, responsive).
- Dónde exactamente se engancha cada disparador y cada detención, siempre dentro de la transacción del hecho que lo causa.
- Cómo resolver dos secuencias con autoStart para el mismo disparador (documentar la elección).
