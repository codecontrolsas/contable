# CRM — Fase 1: seguimiento de leads y clientes

Fecha: 2026-12-23 · Estado: borrador para aprobación

## Por qué

El sistema ya tiene leads, pero son fichas planas: nombre, CUIT, un estado y un campo de notas libre. No hay forma de saber qué se habló con cada empresa, qué quedó comprometido (de nuestro lado y del suyo), cuándo hay que volver a contactarla, ni qué presupuestos se le mandaron sin mirar en varios lugares.

El usuario quiere gestionar las empresas que está contactando o quiere contactar y hacerles seguimiento. Además usa Claude Duet para redactar correos a prospectos y esos borradores se pierden en las conversaciones: quiere tenerlos en el sistema, listos para copiar y pegar en su app de correo.

**Éxito:** abrir un lead y entender en segundos qué pasó y cuál es el próximo paso; entrar cada día a una sola pantalla que diga qué hay que hacer hoy; que ningún correo redactado se pierda.

## Alcance

### Objetivos (Fase 1)
1. Ficha de detalle del lead (hoy no existe; solo hay tabla y modal).
2. Historial cronológico de interacciones, con eventos manuales y automáticos.
3. Compromisos con fecha, de nuestro lado y del de ellos; "próximo paso" visible.
4. Varios contactos por empresa (lead o cliente).
5. Correos guardados: pegar, copiar, marcar enviado, registrar respuesta, con seguimiento automático.
6. Pantalla "Seguimiento" con todos los pendientes, y un widget en el dashboard.
7. Al convertir un lead en cliente, todo el seguimiento pasa al cliente y se ve en su ficha.

### No objetivos (quedan para fases siguientes o descartados)
- Envío de correos desde el sistema, plantillas de correo y firmas (el usuario copia y pega desde su app de correo; decidido).
- Integración con Duet/Claude por API o MCP, y redacción con IA dentro del sistema (decidido: alcanza con pegar).
- Oportunidades, Kanban, probabilidades, motivos de pérdida (Fase 2).
- Secuencias de seguimiento, reportes de embudo, carga de leads por padrón ARCA, importación CSV (fases siguientes).
- Notificaciones por mail o push; tareas programadas en servidor (el sistema no tiene infraestructura de cron/notificaciones).
- Varios usuarios: responsable por lead, asignaciones, "mis pendientes" vs "los de todos". Hoy lo usa una sola persona; se verá si se suma gente.
- Adjuntos en actividades.
- Reconstruir eventos históricos (presupuestos enviados antes de esta fase no generan entradas en el historial).

### Antiobjetivos (sería un fracaso aunque funcione)
- Que registrar una interacción lleve más de unos pocos clics o un formulario largo: si es lento, no se usa.
- Perder datos existentes al pasar de un contacto a varios.
- Un historial lleno de ruido automático que tape lo que el usuario escribió.
- Que la historia del lead quede cortada al convertirlo en cliente.

## Decisiones tomadas con el usuario

- **Lead y Cliente siguen siendo entidades separadas** (Lead y Contractor). No se unifican. Al convertir, el seguimiento pasa al cliente.
- **Modelo de datos: tres tablas separadas** (actividad, compromiso, correo), cada una con `leadId` y/o `contractorId` opcionales, siguiendo el patrón que ya usan `Contact` y `Quote`. Descartadas: una única tabla con tipos (mezcla estados y fechas de cosas distintas, se ensucia con la Fase 2) y una entidad "empresa" intermedia (equivale a la unificación descartada).
- **Al convertir, todos los presupuestos del lead pasan al cliente**, en cualquier estado.
- **Pendientes de leads rechazados, inactivos o eliminados se ocultan**, no se cancelan (ver Pantalla "Seguimiento").
- **Correos: solo pegar y copiar.** Duet los redacta, el usuario los pega en la ficha y los copia a su app de correo.
- **Un solo usuario por ahora.**

## Enfoques considerados (modelo de datos)

| Enfoque | A favor | En contra | Decisión |
|---|---|---|---|
| 1. Tres tablas (actividad, compromiso, correo) con leadId/contractorId | Cada cosa con sus estados y fechas; pendientes = consultas directas; patrón existente | Más tablas | **Elegido** |
| 2. Una tabla "entrada" con un tipo | Historial en una consulta | Campos que solo aplican a un tipo, validaciones sucias, crece mal con Fase 2 | Descartado |
| 3. Entidad "empresa" intermedia | Sin copias al convertir | Media unificación (descartada), migración amplia | Descartado |

## Diseño

### Modelo de datos (Prisma)

Nombres de modelos y campos son orientativos; respetar convenciones del schema (`@map` snake_case, uuid, `companyId`).

**`CrmActivity`** — una entrada del historial.
- `type`: enum `CrmActivityType` = CALL, MEETING, VISIT, EMAIL, WHATSAPP, NOTE, SYSTEM.
- `occurredAt` (fecha y hora; por defecto ahora, editable para cargar algo de ayer).
- `summary` (texto corto, obligatorio): qué pasó.
- `agreements` (texto, opcional): "en qué quedamos".
- `systemEvent`: enum opcional, solo para `type = SYSTEM` (ver eventos automáticos).
- Vínculos opcionales: `leadId`, `contractorId`, `contactId`, `quoteId`, `emailId`.
- `createdBy`, timestamps.

**`CrmCommitment`** — algo que alguien quedó en hacer.
- `description` (texto corto).
- `party`: enum `US` (nosotros) | `THEM` (ellos).
- `dueDate` (fecha, sin hora).
- `status`: PENDING | DONE | CANCELLED; `completedAt`.
- Vínculos opcionales: `leadId`, `contractorId`, `contactId`, `activityId` (la actividad que lo originó), `emailId` (si es el seguimiento de un correo).

**`CrmEmail`** — un correo guardado.
- `toEmail` (texto; se precarga con el email del contacto elegido, editable).
- `subject`, `body` (texto plano, tal como se pegó).
- `status`: PENDING (por enviar) | SENT | REPLIED | DISCARDED.
- `sendOn` (fecha opcional: "enviar el"), `sentAt`, `repliedAt`, `replySummary`.
- Vínculos opcionales: `leadId`, `contractorId`, `contactId`, `quoteId`.

En las tres: al menos uno de `leadId` / `contractorId` es obligatorio (validar en el server action). Índices por `companyId` + estado + fecha para las consultas de pendientes.

**`Contact`** — pasa de 1:1 a 1:N.
- Se quita `@unique` de `leadId` y `contractorId`; `Lead.contact` y `Contractor.contact` pasan a `contacts Contact[]`.
- Nuevo `isPrimary Boolean @default(false)`. Migración: todo contacto hoy vinculado queda `isPrimary = true`.
- Los formularios actuales de lead y cliente siguen editando el **contacto principal**, para no cambiar su uso. Los demás contactos se gestionan desde la ficha. Solo uno principal por empresa (al marcar otro, se desmarca el anterior).
- La lista de Contactos existente sigue funcionando (columna de vínculo).

### "Próximo paso"

No es un campo aparte: es **el compromiso pendiente de nuestro lado (`party = US`) con la fecha más próxima**. Un lead activo (estado NEW, CONTACTED o NEGOTIATING) sin ningún compromiso US pendiente se marca **"Sin próximo paso"**. Así no hay dos lugares donde mantener lo mismo.

### Eventos automáticos en el historial

Se registran como `CrmActivity` con `type = SYSTEM` y su `systemEvent`, desde las acciones existentes:
- Lead: cambio de estado; conversión a cliente.
- Presupuesto vinculado a un lead o cliente: enviado, aceptado, rechazado, vencido.
- Correo: marcado como enviado; respuesta registrada.
- Compromiso: completado (para que quede en la historia lo cumplido).

No se registran: creación de presupuesto en borrador, ediciones, ni creación/edición de compromisos o correos (se ven en sus paneles; evita ruido). Las entradas SYSTEM se muestran con estilo discreto y se pueden ocultar con un filtro "Solo lo que cargué yo". No se editan ni borran; las manuales sí.

Una única función interna del módulo comercial registra el evento (empresa, lead/cliente, tipo, referencia). El vencimiento automático de presupuestos hoy ocurre con un `updateMany` al listar (`quotes/list/actions.server.ts`); hay que obtener antes los ids afectados para registrar el evento.

### Conversión de lead a cliente

Hoy hay **dos caminos** que crean un cliente desde un lead:
- `convertLeadToClient` en `leads/list/actions.server.ts` (mueve el contacto).
- `createCustomerFromLead` en `quotes/list/actions.server.ts` (al aceptar un presupuesto; hoy **no** mueve el contacto).

Ambos deben usar una misma función, dentro de la transacción, que:
- completa `contractorId` en todas las actividades, compromisos y correos del lead (sin borrar `leadId`);
- completa `contractorId` en **todos los presupuestos del lead, cualquiera sea su estado** (decidido con el usuario): los rechazados y vencidos quedan como historia en la pestaña Presupuestos del cliente; los borradores y enviados siguen su curso y pueden facturarse al cliente nuevo;
- mueve todos los contactos al cliente conservando cuál es el principal;
- registra el evento de conversión.

Esto además corrige que el segundo camino hoy pierde el contacto y deja afuera los otros presupuestos del lead.

### Pantallas

**1. Ficha del lead** — nueva ruta `/dashboard/company/commercial/leads/[id]`. El nombre en la tabla de leads pasa a ser un link a la ficha.

```
┌──────────────────────────────────────────────────────────────────────┐
│ ACME S.A.  · CUIT 30-...   [Negociando ▾]         [Convertir a cliente]│
│ Próximo paso: Enviar presupuesto revisado · vie 27/12  (vencido en rojo)│
│ [+ Actividad]  [+ Compromiso]  [+ Correo]                              │
├───────────────────────────────────────┬──────────────────────────────┤
│ HISTORIAL                [filtro]     │ COMPROMISOS PENDIENTES        │
│ ● 23/12 Llamada con Juan Pérez        │ Nosotros                      │
│   "Interesados en 3 equipos"          │  ☐ Enviar presupuesto · 27/12 │
│   Quedamos: mandarles precio el vie   │ Ellos                         │
│ ○ 20/12 Presupuesto P-0012 enviado    │  ☐ Mandar pliego · 30/12      │
│ ● 18/12 Reunión ...                   │ CORREOS                       │
│                                       │  ✉ Seguimiento P-0012 · por   │
│                                       │    enviar  [Copiar] [Enviado] │
│                                       │ CONTACTOS                     │
│                                       │  ★ Juan Pérez · Compras       │
│                                       │    María Gómez · Técnica      │
│                                       │ PRESUPUESTOS                  │
│                                       │  P-0012 · Enviado · $ 1.2M    │
└───────────────────────────────────────┴──────────────────────────────┘
```
En móvil, la columna derecha va arriba del historial, colapsable por sección. Los datos de la empresa (dirección, notas actuales) se editan con el modal existente.

**Lead convertido** *(decisión de implementación)*: al abrir `/leads/[id]` de un lead CONVERTED se redirige a la ficha del cliente, donde ya está todo el seguimiento. Así nada se crea solo con `leadId` después de convertir.

**2. Ficha del cliente** — nueva pestaña **"Seguimiento"** en `clients/detail` con los mismos componentes (historial, compromisos, correos, contactos). Incluye lo heredado del lead.

**3. Pantalla "Seguimiento"** — nueva ruta `/dashboard/company/commercial/followup`, ítem nuevo en el sidebar (Comercial → Ventas, junto a Leads). Secciones:
- **Vencidos** y **Para hoy** (compromisos nuestros).
- **Próximos 7 días**.
- **Esperando de ellos**: compromisos de ellos pendientes, resaltando los vencidos.
- **Correos por enviar**: PENDING, con los que tienen `sendOn` vencido arriba.
- **Correos sin respuesta**: SENT hace más de 7 días sin respuesta registrada.
- **Leads sin próximo paso**.

**Leads fuera de juego** (decidido con el usuario): los compromisos y correos de leads en estado REJECTED o INACTIVE, o eliminados (`isActive = false`), **no aparecen** en esta pantalla ni en el widget. No se modifican: si el lead se reactiva, vuelven a aparecer tal como estaban. En la ficha del lead se siguen viendo. Los de leads CONVERTED se muestran por el cliente.

Cada fila muestra la empresa (link a su ficha) y acciones rápidas: completar, posponer (+1 día, +3 días, +1 semana, elegir fecha), y en correos copiar / marcar enviado.

**4. Widget de dashboard** — "Seguimiento comercial" en la categoría Comercial de `DASHBOARD_WIDGETS`: contadores (vencidos, hoy, correos por enviar) y los 5 más urgentes, con link a la pantalla.

**5. Tabla de leads** — nuevas columnas "Próximo paso" (descripción + fecha, en rojo si está vencido, aviso si no hay) y "Último contacto" (fecha de la última actividad no SYSTEM). Filtro "Sin próximo paso / Vencidos".

### Flujos

**Registrar actividad** (desde la ficha): tipo (botones con ícono), fecha (hoy por defecto), contacto (opcional, del listado de la empresa), resumen, "en qué quedamos" (opcional). Debajo, opcional: **"Agregar compromiso"** en línea (descripción, nosotros/ellos, fecha), que se guarda vinculado a la actividad. Un solo formulario corto.

**Compromisos**: crear suelto o desde una actividad; completar con un clic (registra evento); posponer; cancelar.

**Correos**:
1. "+ Correo": contacto (precarga el email), asunto, cuerpo (pegado), "enviar el" (opcional), presupuesto vinculado (opcional). Queda PENDING.
2. Botones **Copiar destinatario / Copiar asunto / Copiar cuerpo**, para pegar en la app de correo.
3. **"Marcar como enviado"**: pasa a SENT, registra evento, y pregunta "¿Cuándo hago seguimiento?" con fecha sugerida a 5 días (se puede omitir). Si se elige fecha, crea un compromiso US "Seguimiento: <asunto>" vinculado al correo.
4. **"Registrar respuesta"**: pasa a REPLIED con un resumen opcional, registra evento y completa automáticamente el compromiso de seguimiento vinculado si sigue pendiente.
5. Descartar: pasa a DISCARDED, sale de los pendientes.

### Permisos

Nuevo módulo de permisos `commercial.followup` ("Seguimiento") para actividades, compromisos, correos y la pantalla de Seguimiento (view/create/update/delete), mapeado al módulo activable `commercial` en `PERMISSION_MODULE_MAP` y agregado a `MODULE_GROUPS.comercial`. La ficha del lead exige además `commercial.leads: view`; la pestaña del cliente, `commercial.clients: view`. Contactos múltiples usan los permisos de `commercial.contacts`. Se aplica en los tres niveles (actions, PermissionGuard, usePermissions).

### Ubicación en el código

Todo dentro del módulo `commercial`:
- `commercial/features/leads/detail/` — ficha del lead.
- `commercial/features/followup/` — pantalla de Seguimiento y los server actions de actividades, compromisos y correos.
- `commercial/shared/followup/` (o similar) — componentes reutilizados por la ficha del lead y la pestaña del cliente (historial, panel de compromisos, panel de correos, contactos) y la función que registra eventos.
- Widget en `modules/dashboard`, consultando por `shared/` según la regla de no importar entre módulos.

### Pruebas y documentación

- El repo usa Vitest (`npm test`); no hay carpeta `cypress/` en este árbol aunque CLAUDE.md la menciona. Pruebas de server actions con Vitest, priorizando: conversión por ambos caminos mueve todo el seguimiento y los contactos; eventos automáticos de presupuestos; cálculo de "próximo paso" y "sin próximo paso"; consultas de la pantalla de Seguimiento; migración de contactos (isPrimary).
- Documentación: `docs/modules/commercial.md`, `docs/architecture/data-model.md`, `docs/architecture/auth-and-permissions.md` (nuevo permiso) y guía de usuario en `_CommercialGuide.tsx` (sección CRM).

## Queda a criterio de quien implemente

- Nombres exactos de modelos, enums, componentes y rutas internas de archivos.
- Diseño visual fino dentro de shadcn/ui, siempre responsive.
- Cómo componer las consultas de la pantalla de Seguimiento y el widget.
- Si el filtro de la tabla de leads es un facet o un toggle.
- Cálculo de "hoy" con la zona horaria de la empresa/Argentina usando moment.
