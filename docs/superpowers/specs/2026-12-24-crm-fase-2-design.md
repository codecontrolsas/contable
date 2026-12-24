# CRM Fase 2 — Oportunidades, tablero y presupuestos en el seguimiento

Fecha: 2026-12-24 · Rama: `feat/crm-fase-2` (desde `dev`) · Fase anterior: `docs/superpowers/specs/2026-12-23-crm-fase-1-design.md`

## Intención

La Fase 1 dejó el seguimiento por empresa (historial, compromisos, próximo paso, correos). Pero con una misma empresa el usuario puede tener **más de un negocio abierto a la vez**, también con clientes actuales, y hoy no hay forma de seguir cada negocio por separado ni de ver de un vistazo **a cuál llamar hoy y qué negocio está trabado**. Eso es lo que quiere del tablero; los montos son un dato secundario.

## Objetivos

1. **Oportunidad**: un negocio con nombre, etapa, monto, fecha estimada de cierre y, si se pierde, motivo. Cuelga de un lead o de un cliente (igual que el seguimiento de la Fase 1). Una empresa puede tener varias.
2. **La oportunidad es una etiqueta del seguimiento**: actividades, compromisos, correos y presupuestos siguen viviendo en la ficha de la empresa y pueden quedar vinculados (opcionalmente) a una oportunidad.
3. **Tablero Kanban** de oportunidades orientado a actuar: "para hoy" y "trabadas" primero, acciones rápidas sin salir del tablero.
4. **Presupuestos dentro del seguimiento**: avance automático de etapa al enviar, sugerencia de "ganada" al aceptar, y secciones de presupuestos sin respuesta y por vencer en Seguimiento.
5. **Alta de leads por CUIT** con el padrón de ARCA (ya existe para clientes).

## No objetivos

- Probabilidad, proyección ponderada, totales de plata por columna, reportes de embudo (el usuario no los pidió: quiere decidir a quién llamar).
- Etapas configurables por empresa (lista fija; si cambian, se tocan en código).
- Ficha propia (página) de la oportunidad — descartado en favor del panel lateral (ver Enfoques).
- Crear oportunidades automáticamente a partir de presupuestos.
- Tareas programadas, notificaciones, envío de mails, secuencias, IA, importación CSV, varios usuarios (siguen fuera, como en la Fase 1).

## Antiobjetivos

- Que la historia de una empresa quede repartida entre sus negocios (una llamada donde se habló de dos negocios no debe partirse).
- Que mover una tarjeta o registrar una llamada desde el tablero lleve más de un par de clics.
- Que "trabada" marque casi todo (ruido): las reglas tienen que ser pocas y claras.
- Perder o desordenar datos de leads que hoy están "En negociación".

## Decisiones tomadas con el usuario

- **Varios negocios por empresa** → entidad Oportunidad propia.
- **Etapas fijas**: Contacto → Presupuesto enviado → Negociación → Ganado / Perdido.
- **El tablero es para actuar**: "a cuál llamar hoy" y "qué negocio está trabado". Sin totales de plata.
- **Enfoque "etiqueta del seguimiento"** (ver Enfoques).
- Propuestas del asistente que el usuario aceptó sin cambios: oportunidades para leads y clientes; al convertir un lead pasan al cliente; monto desde el presupuesto vigente o a mano; motivo de pérdida de una lista; al aceptar un presupuesto se *sugiere* ganar (no se hace solo); al ganar sobre un lead se ofrece convertirlo; "En negociación" deja de ser un estado del lead; consulta ARCA en el alta de leads; definición de "trabada"; filtros "Para hoy" / "Trabadas"; en mobile columnas como pestañas.

## Enfoques considerados

| Enfoque | A favor | En contra | Decisión |
|---|---|---|---|
| 1. Oportunidad como etiqueta del seguimiento (registros de la empresa con `opportunityId` opcional; panel lateral en el tablero; panel en la ficha de la empresa) | Historia en un solo lugar; reutiliza la Fase 1 con un filtro; se actúa sin salir del tablero | La oportunidad no tiene página propia | **Elegido** |
| 2. Oportunidad con ficha propia (historial, compromisos, correos propios) | Cada negocio aislado; escala con negocios largos | Información repartida; más pantallas y código; para actuar hay que salir del tablero | Descartado |
| 3. Tablero suelto con próximo paso como texto+fecha en la oportunidad | Lo más barato | No permite "trabada por falta de movimiento"; duplica los compromisos de la Fase 1 | Descartado |

## Diseño

### Modelo de datos (Prisma)

Nombres orientativos; respetar convenciones del schema (`@map` snake_case, uuid, `companyId`, relaciones con nombres como en la Fase 1).

**`CrmOpportunity`**
- `name` (obligatorio, p. ej. "Mantenimiento flota 2027").
- `stage`: enum `CrmOpportunityStage` = CONTACT, QUOTE_SENT, NEGOTIATION, WON, LOST. Por defecto CONTACT.
- `amount` Decimal(12,2) opcional y `currency` (enum `Currency` existente, por defecto ARS): monto cargado a mano.
- `expectedCloseDate` `@db.Date` opcional.
- `lossReason`: enum `CrmLossReason` = PRICE, COMPETITOR, NO_BUDGET, NO_RESPONSE, OTHER (solo si LOST); `lossNote` texto opcional (obligatorio si OTHER).
- `stageChangedAt` (fecha y hora del último cambio de etapa; al crear = createdAt), `closedAt` (al pasar a WON/LOST; se limpia al reabrir).
- Vínculos: `leadId` / `contractorId` (igual que la Fase 1: al menos uno; al convertir se completa `contractorId` y se conserva `leadId`), `companyId`, `createdBy`, timestamps.
- Se agrega `opportunityId` opcional (`onDelete: SetNull`) a `CrmActivity`, `CrmCommitment`, `CrmEmail` y `Quote`.
- Índices para el tablero: `(companyId, stage)`; y `opportunityId` en las tablas vinculadas.
- Eliminar una oportunidad la borra físicamente; los registros vinculados quedan en la empresa sin oportunidad (SetNull). Se confirma con AlertDialog.

**Nuevos eventos de sistema** (`CrmSystemEvent`): OPPORTUNITY_CREATED, OPPORTUNITY_STAGE_CHANGED (con etapa anterior y nueva en el resumen), OPPORTUNITY_WON, OPPORTUNITY_LOST (con motivo). Se registran con `opportunityId` y la empresa, igual que los eventos de la Fase 1.

### Reglas

- **Monto mostrado**: si la oportunidad tiene presupuestos vinculados en estado SENT, ACCEPTED o COMPLETED (aceptado y facturado), el del más reciente por `issueDate` (su `total` y `currency`); si no, `amount` manual; si no hay ninguno, "Sin monto".
- **Próximo paso de la oportunidad**: el compromiso NUESTRO (US) PENDIENTE vinculado a ella con fecha más próxima (misma regla que la Fase 1, filtrada por oportunidad). El próximo paso de la empresa sigue siendo el de la Fase 1 (todos sus compromisos).
- **Herencia de la oportunidad** (para que las vinculaciones no dependan de acordarse): el compromiso creado dentro de una actividad hereda la oportunidad de la actividad; el seguimiento que crea "Marcar como enviado" hereda la del correo; los eventos de sistema de un presupuesto, correo o compromiso vinculado llevan su `opportunityId`; duplicar un presupuesto conserva la oportunidad.
- **Último movimiento**: el máximo entre `stageChangedAt` y el `occurredAt` de la actividad más reciente vinculada a la oportunidad (manual o de sistema).
- **Trabada** (solo etapas abiertas CONTACT/QUOTE_SENT/NEGOTIATION), si se cumple cualquiera — se muestra el primer motivo que aplique en este orden:
  1. Próximo paso vencido → "Próximo paso vencido".
  2. Sin próximo paso → "Sin próximo paso".
  3. Último movimiento hace más de `OPPORTUNITY_STALLED_DAYS = 14` días → "Sin movimiento hace N días".
- **Para hoy**: oportunidad abierta cuyo próximo paso vence hoy o está vencido.
- Fechas por día argentino (`todayKey`/`dateKey` de `src/shared/lib/followup`), como en la Fase 1.
- **Visibilidad**: las oportunidades de leads REJECTED / INACTIVE / eliminados no aparecen en el tablero ni en Seguimiento (misma regla `visibleFollowupWhere` de la Fase 1). Las de clientes siempre se ven.

### Automatismos con presupuestos

- Cuando un presupuesto vinculado a una oportunidad en CONTACT pasa a SENT (por `updateQuoteStatus` u otro camino que lo envíe), la oportunidad pasa a QUOTE_SENT y se registra OPPORTUNITY_STAGE_CHANGED. En otras etapas no se mueve.
- Vincular a una oportunidad en CONTACT un presupuesto que ya está SENT, ACCEPTED o COMPLETED (desde el panel, el formulario o la migración) también la pasa a QUOTE_SENT con su evento.
- Cuando una oportunidad abierta tiene un presupuesto vinculado en ACCEPTED o COMPLETED, no se cambia la etapa: la tarjeta y el panel muestran el aviso **"Presupuesto P-XXXX aceptado — ¿marcar como ganada?"** con un botón. Es un cálculo (no un flag guardado).
- Al pasar una oportunidad de un **lead no convertido** a WON, se ofrece en un diálogo "Convertir a cliente" (abre la conversión existente). Rechazarlo no deshace la ganada.
- Al convertir un lead en cliente, sus oportunidades pasan al cliente (se suma a `transferLeadFollowupToClient`, en la misma transacción).

### Estado del lead: sale "En negociación"

- `LeadStatus` queda: NEW, CONTACTED, CONVERTED, REJECTED, INACTIVE. El estado describe la relación con la empresa; el avance de cada negocio vive en la oportunidad.
- Migración de datos (en la misma migración, antes de quitar el valor del enum): por cada lead activo en NEGOTIATING se crea una oportunidad "Negocio con <nombre del lead>" en etapa NEGOTIATION; como ese lead tenía un solo negocio, se le vinculan **todos** sus registros de seguimiento (actividades, compromisos, correos) y sus presupuestos en DRAFT/SENT/ACCEPTED/COMPLETED; `stageChangedAt` = la actividad más reciente del lead o, si no tiene, su `updatedAt` (no la fecha de la migración, para que no queden todas "sin movimiento" el mismo día). El lead pasa a CONTACTED. Los leads inactivos en NEGOTIATING solo pasan a CONTACTED.
- Actualizar todo lo que usa NEGOTIATING (constantes `ACTIVE_LEAD_STATUSES`, mappers, badges, columnas, filtros, tests, guía).

### Pantallas

**1. Tablero "Oportunidades"** — `/dashboard/company/commercial/opportunities`, ítem de menú "Oportunidades" debajo de "Seguimiento".
- Columnas abiertas: Contacto, Presupuesto enviado, Negociación. Cada una con la cantidad de tarjetas. Orden dentro de la columna: vencidas, para hoy, trabadas, resto por fecha de próximo paso.
- Ganado y Perdido: columnas angostas colapsadas al costado (expandibles) con las cerradas en los últimos 30 días.
- Arriba: búsqueda por empresa u oportunidad, filtros rápidos "Para hoy" y "Trabadas" (excluyentes con "Todas"), botón "Nueva oportunidad" (elige lead o cliente).
- Tarjeta: nombre de la empresa (con marca Lead/Cliente), nombre de la oportunidad, próximo paso con marca **Hoy** / **Vencido**, motivo de trabada si aplica, aviso de presupuesto aceptado si aplica, monto y fecha estimada de cierre en chico.
- Escritorio: arrastrar entre columnas (`@dnd-kit`, ya instalado). Soltar en Perdido pide el motivo; soltar en Ganado sobre un lead ofrece convertir. Mobile: pestañas por etapa y cambio de etapa con un selector en la tarjeta/panel.
- Al tocar una tarjeta se abre un **panel lateral** (Sheet): encabezado (nombre, empresa con enlace a su ficha, etapa, monto, fecha de cierre, Editar, Eliminar); próximo paso con Completar/Posponer; botones Actividad / Compromiso / Correo que crean registros ya vinculados a la oportunidad y a su empresa; presupuestos vinculados (con "Vincular presupuesto" de los de esa empresa sin oportunidad); historial filtrado por la oportunidad. Reutiliza los componentes de la Fase 1.

**2. Ficha del lead y del cliente** (Fase 1)
- Panel "Oportunidades": abiertas con etapa y próximo paso, "Nueva oportunidad", cerradas colapsadas. Tocar una abre el mismo panel lateral.
- El historial suma un selector "Todas / <oportunidad>" para filtrarlo.
- Los diálogos de Actividad, Compromiso y Correo suman un campo opcional "Oportunidad" (solo si la empresa tiene oportunidades abiertas). Si la empresa tiene **exactamente una** oportunidad abierta, viene preseleccionada (se puede quitar); con varias, viene vacío. Si se abre desde el panel de una oportunidad, viene con esa oportunidad. (Decisión del asistente, ver "Herencia de la oportunidad".)
- El formulario de presupuesto suma "Oportunidad" opcional cuando hay lead o cliente elegido.

**3. Seguimiento** (Fase 1) suma tres secciones:
- "Oportunidades trabadas" (con su motivo).
- "Presupuestos sin respuesta": SENT, enviados hace más de `QUOTE_NO_REPLY_DAYS = 7` días. Fecha de envío = el evento QUOTE_SENT más reciente del historial; si no hay (enviados antes de la Fase 1), `issueDate`.
- "Presupuestos por vencer": SENT con `expirationDate` entre hoy y hoy + `QUOTE_EXPIRING_DAYS = 7`.
- El widget del dashboard suma el contador "Trabadas".

**4. Alta de lead por CUIT**: el formulario de lead suma el botón "Consultar en ARCA" (mismo comportamiento que en clientes: completa razón social y domicilio sin pisar lo escrito; se oculta si no hay credencial ARCA activa). Requiere permiso `commercial.leads` create. Reutilizar `_CuitPadronLookup` / `padron-fill` / `lookupTaxpayer` dentro del módulo comercial, generalizando lo necesario.

### Permisos y módulo

- Permiso nuevo `commercial.opportunities` (view/create/update/delete); la migración copia los permisos de `commercial.leads`. Registrar en constants, `PERMISSION_MODULE_MAP` (→ commercial), selector de roles, docs.
- Qué permiso pide cada cosa: crear, editar, mover de etapa, eliminar oportunidades y vincular/desvincular presupuestos → `commercial.opportunities` (create/update/delete); ver el tablero y el panel → `commercial.opportunities` view; los botones Actividad / Compromiso / Correo y Completar / Posponer del panel → los de `commercial.followup` como en la Fase 1 (se ocultan sin ese permiso); la lista de presupuestos del panel → `commercial.quotes` view.
- Vincular un registro a una oportunidad exige que pertenezcan a la misma empresa (lead/cliente) y a la empresa activa.

### Documentación

- Guía de usuario (_CrmFollowupGuide / _CommercialGuide): oportunidades, tablero, trabadas, automatismos con presupuestos, ARCA en leads, cambio de estados del lead.
- `docs/modules/commercial.md`, `docs/architecture/data-model.md`, `docs/architecture/auth-and-permissions.md`.

## Lo que queda al constructor

- Componentes y partición de archivos (respetar < 200 líneas, prefijo `_`, Server Components por defecto).
- Cómo se calcula el tablero en servidor (una consulta por etapa o una sola agrupada), siempre sin N+1.
- Detalles visuales del Sheet y de las tarjetas.
- Si el filtro del historial por oportunidad va en URL o en estado local.

## Cuestiones a verificar en el plan

- Quitar un valor de un enum en PostgreSQL con Prisma (recrear el tipo) sin romper la migración ni los datos.
- Todos los caminos que ponen un presupuesto en SENT/ACCEPTED (para el automatismo).
