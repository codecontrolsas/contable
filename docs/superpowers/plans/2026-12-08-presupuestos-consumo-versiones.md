# Presupuestos a consumo, versiones y pendientes al facturar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Líneas de presupuesto "a consumo", versiones de presupuestos aceptados (agregar cantidad / cambiar precio), Finalizar, y facturar ítems pendientes de presupuestos desde la factura, con lo facturado contado al confirmar y devuelto al anular.

**Architecture:** La lógica pura vive en archivos testeados con vitest (`quotes/shared/quote-calculations.ts`, `commercial/shared/quote-invoicing.ts`, `quotes/shared/quote-versions.ts`). Las líneas de factura guardan `quoteLineId`; un helper server-only (`quote-invoicing.server.ts`) suma/resta `invoicedQty` y recalcula el estado del presupuesto dentro de la transacción de `confirmInvoice` / `cancelInvoice`. Las versiones guardan un snapshot JSON en `QuoteVersion` y actualizan las mismas líneas.

**Tech Stack:** Next.js 16 server actions, Prisma 7 (PostgreSQL), React Hook Form + Zod, TanStack Query, shadcn/ui, vitest, moment.

**Spec:** `docs/superpowers/specs/2026-12-08-presupuestos-consumo-versiones-design.md`

## Global Constraints

- Rama `feat/quote-consumption-versions` (sale de `feat/usd-invoicing`; ya existe con el spec commiteado).
- `checkPermission()` al inicio de cada server action; ver/editar presupuestos: `'commercial.quotes'` (`view`/`update`); facturas: `'commercial.invoices'`.
- Decimal → `Number()` antes de devolver a client components; client components con prefijo `_`; AlertDialog (nunca `confirm()`); `moment`; `logger` (nunca `console.*`); sin `: any` nuevos; componentes nuevos < 200 líneas.
- Migración solo aditiva: presupuestos existentes quedan `version = 1`, líneas `FIXED`, `closedManually = false`; facturas existentes sin `quoteLineId` no se tocan.
- No hay base local: comandos Prisma con `DATABASE_URL=postgresql://u:p@localhost:5432/dummy`. Línea base de `npx tsc --noEmit` = 202 errores; ninguna tarea agrega errores nuevos.
- Cantidades se comparan en milésimas (`Math.round(x * 1000)`); importes en centavos.
- Textos de UI en español rioplatense; textos fijados por el spec: "Según consumo", "Pendiente de presupuestos aceptados", "Nueva versión", "Finalizar", "Historial de versiones".

## Review Focus

1. Dos borradores con la misma última cuota: el segundo en confirmarse debe fallar con mensaje claro, no dejar `invoicedQty` > cantidad.
2. Anular una factura de un presupuesto **Finalizado a mano**: devuelve la cantidad pero el presupuesto sigue Completado; si estaba Completado por facturación, vuelve a Aceptado.
3. Cantidades decimales (0,5 h; 11,999 de 12): pendiente y completado sin errores de coma flotante.
4. Línea de presupuesto de **otro cliente** o de otra empresa enviada a `createInvoice`/`updateInvoice` (manipulando el request): rechazada en el servidor.
5. Borradores viejos (creados antes de este cambio, sin `quoteLineId`) se confirman y anulan sin tocar presupuestos; el flujo "Facturar" ya no llama `updateQuoteAfterInvoice`, así que no se cuenta dos veces.

---

### Task 1: Modelo de datos y totales del presupuesto con líneas a consumo

**Files:**
- Modify: `prisma/schema.prisma` (enum nuevo, `Quote`, `QuoteLine`, modelo `QuoteVersion`, `SalesInvoiceLine`)
- Create: `prisma/migrations/20261208180000_quote_consumption_versions/migration.sql`
- Create: `src/modules/commercial/features/quotes/shared/quote-calculations.ts`
- Test: `src/modules/commercial/features/quotes/shared/quote-calculations.test.ts`
- Modify: `src/modules/commercial/features/quotes/list/actions.server.ts:20-104` (mover helpers de cálculo; `createQuote`/`updateQuote` usan `computeQuoteAmounts`)

**Interfaces:**
- Produces:
  - Prisma: `enum QuoteLineBillingMode { FIXED CONSUMPTION }` (`@@map("quote_line_billing_mode")`); `QuoteLine.billingMode QuoteLineBillingMode @default(FIXED) @map("billing_mode")`; `Quote.version Int @default(1)`; `Quote.closedManually Boolean @default(false) @map("closed_manually")`; `Quote.versions QuoteVersion[]`; `model QuoteVersion { id, quoteId (FK cascade), version Int, lines Json, subtotal Decimal(12,2), vatAmount Decimal(12,2) @map("vat_amount"), total Decimal(12,2), reason String?, createdBy String @map("created_by"), createdAt @default(now()) @map("created_at"); @@unique([quoteId, version]); @@map("quote_versions") }`; `SalesInvoiceLine.quoteLineId String? @map("quote_line_id") @db.Uuid` → `QuoteLine` `onDelete: SetNull`, `@@index([quoteLineId])`, back-relation `QuoteLine.invoiceLines SalesInvoiceLine[]`.
  - `type QuoteLineCalcInput = { billingMode: 'FIXED' | 'CONSUMPTION'; quantity: number; unitPrice: number; vatRate: number; discountPercent: number | null; discountAmount: number | null }`
  - `calculateQuoteLineAmounts(line: QuoteLineCalcInput): { baseAmount; discountValue; subtotal; vatAmount; total }` — línea CONSUMPTION devuelve todo en 0.
  - `computeQuoteAmounts(input: { lines: QuoteLineCalcInput[]; globalDiscountPercent: number | null; globalDiscountAmount: number | null }): { lines: Array<ReturnType<typeof calculateQuoteLineAmounts>>; subtotal: number; vatAmount: number; total: number; totalBeforeDiscount: number; discountTotal: number }` — mismas fórmulas que los helpers actuales (`calculateLineAmounts`, `calculateGlobalDiscount`, `calculateQuoteTotalsWithGlobalDiscount`), el descuento global solo se reparte sobre líneas FIXED.

- [ ] **Step 1: Escribir los tests que fallan** en `quote-calculations.test.ts`:
  - `fixed line keeps current math`: `{FIXED, quantity 12, unitPrice 560, vatRate 21, null, null}` → subtotal 6720, vatAmount 1411.2, total 8131.2.
  - `consumption line contributes zero`: `{CONSUMPTION, quantity 0, unitPrice 45, vatRate 21, discountPercent 10}` → subtotal 0, total 0.
  - `quote totals ignore consumption lines`: líneas Meyro (12×560 FIXED, 2×225 FIXED, 45/65/80 CONSUMPTION, IVA 21) → subtotal 7170, vatAmount 1505.7, total 8675.7.
  - `global discount spreads only over fixed lines`: mismas líneas + `globalDiscountPercent 10` → subtotal 6453, discountTotal 717.
- [ ] **Step 2: Correr y ver que fallan.** Run: `npx vitest run src/modules/commercial/features/quotes/shared/quote-calculations.test.ts` — Expected: FAIL (módulo no existe).
- [ ] **Step 3: Implementar `quote-calculations.ts`** moviendo los tres helpers de `actions.server.ts` y agregando el manejo de CONSUMPTION. `createQuote`, `updateQuote` y `duplicateQuote` pasan a usar `computeQuoteAmounts` (sin cambio de comportamiento para líneas FIXED; `billingMode` todavía no viene del form: usar `'FIXED'`).
- [ ] **Step 4: Schema + migración.** Editar `schema.prisma` como en Produces; escribir el SQL a mano (CREATE TYPE, ALTER TABLE ADD COLUMN con defaults, CREATE TABLE `quote_versions` con FK cascade y unique, ADD COLUMN `quote_line_id` en `sales_invoice_lines` + FK `ON DELETE SET NULL` + índice). Run: `DATABASE_URL=postgresql://u:p@localhost:5432/dummy npx prisma validate && DATABASE_URL=postgresql://u:p@localhost:5432/dummy npx prisma generate` — Expected: "The schema ... is valid" y cliente generado.
- [ ] **Step 5: Verificar.** Run: `npx vitest run src/modules/commercial/features/quotes/shared/quote-calculations.test.ts` → PASS; `npx tsc --noEmit 2>&1 | grep -c "error TS"` → ≤ 202.
- [ ] **Step 6: Commit** `feat(quotes): modelo de líneas a consumo y versiones; cálculo de totales`.

---

### Task 2: Líneas a consumo en el formulario, detalle y PDF del presupuesto; solo vencen los enviados

**Files:**
- Modify: `src/modules/commercial/features/quotes/shared/validators.ts` (línea: `billingMode`)
- Test: `src/modules/commercial/features/quotes/shared/validators.test.ts` (crear)
- Modify: `src/modules/commercial/features/quotes/create/components/_QuoteForm.tsx` (selector Fija / A consumo por línea; ocultar cantidad; descuento solo % en consumo; totales en vivo con `computeQuoteAmounts`)
- Modify: `src/modules/commercial/features/quotes/list/actions.server.ts` (`createQuote`/`updateQuote`/`duplicateQuote` persisten `billingMode`; `getQuoteById` devuelve `billingMode`, `version`, `closedManually`; `checkExpiredQuotes` y el auto-expirar de `getQuoteById` solo para `SENT`)
- Modify: `src/modules/commercial/features/quotes/detail/QuoteDetail.tsx`, `src/modules/commercial/features/quotes/shared/pdf/{types,data-mapper,QuoteTemplate}.tsx`, `src/modules/commercial/features/quotes/edit/EditQuote.tsx` (initialData con `billingMode`)

**Interfaces:**
- Consumes: `computeQuoteAmounts`, `calculateQuoteLineAmounts` (Task 1).
- Produces: `quoteLineSchema` con `billingMode: z.enum(['FIXED','CONSUMPTION']).default('FIXED')`; server `createQuoteSchema` acepta `quantity` ≥ 0 y valida con `superRefine`: FIXED → cantidad > 0 ("La cantidad es requerida"); CONSUMPTION → `discountAmount` vacío ("Las líneas a consumo solo admiten descuento porcentual"); en CONSUMPTION la cantidad se guarda 0. `getQuoteById(...).lines[i].billingMode`, `.version`, `.closedManually`.

- [ ] **Step 1: Tests que fallan** en `validators.test.ts`: `accepts consumption line without quantity` (quantity `''`, billingMode CONSUMPTION → parse ok, quantity 0); `rejects fixed line with zero quantity`; `rejects consumption line with discount amount` (mensaje exacto de arriba); `defaults billingMode to FIXED`.
- [ ] **Step 2: Correr.** `npx vitest run src/modules/commercial/features/quotes/shared/validators.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar validadores** y persistencia de `billingMode` en las actions; vencimiento solo `SENT` (`status: 'SENT'` en `checkExpiredQuotes`, `quote.status === 'SENT'` en `getQuoteById`).
- [ ] **Step 4: UI.** Formulario: selector por línea; en A consumo el campo cantidad se reemplaza por el texto "Según consumo" y el precio se rotula "Precio por unidad". Detalle: línea a consumo muestra cantidad "Según consumo", total "—" y "Facturado: {invoicedQty} {unidad}"; título con "v{version}" si version > 1. PDF: cantidad "Según consumo", importe "—"; no entra en el resumen de IVA. Extraer el selector a `_QuoteLineBillingModeField.tsx` si `_QuoteForm.tsx` crece.
- [ ] **Step 5: Verificar.** Test del Step 1 → PASS; `npm test` → todo verde; tsc ≤ 202.
- [ ] **Step 6: Commit** `feat(quotes): líneas a consumo en formulario, detalle y PDF`.

---

### Task 3: Lógica pura de facturación desde presupuestos

**Files:**
- Create: `src/modules/commercial/shared/quote-invoicing.ts`
- Test: `src/modules/commercial/shared/quote-invoicing.test.ts`

**Interfaces:**
- Produces:
  - `type QuoteLineBillingState = { billingMode: 'FIXED' | 'CONSUMPTION'; quantity: number; invoicedQty: number }`
  - `pendingToInvoice(line: QuoteLineBillingState): number | null` — `null` = a consumo (sin tope); FIXED → `max(0, quantity − invoicedQty)` redondeado a 3 decimales.
  - `isQuoteFullyInvoiced(lines: QuoteLineBillingState[]): boolean` — `false` si hay alguna CONSUMPTION; si no, todas con pendiente 0 (comparación en milésimas).
  - `nextQuoteStatusAfterInvoicing(current: QuoteStatus, closedManually: boolean, lines: QuoteLineBillingState[]): QuoteStatus` — ACCEPTED + completo → COMPLETED; COMPLETED + `!closedManually` + incompleto → ACCEPTED; cualquier otro caso → `current`.
  - `prorateDiscountAmount(discountAmount: number | null, billedQty: number, soldQty: number): number | null` — `null` si no hay descuento o `soldQty` ≤ 0; si no `round2(discountAmount × billedQty / soldQty)`.
  - `quoteLineInvoiceError(input: { quote: { companyId: string; contractorId: string | null; status: QuoteStatus; number: string }; line: QuoteLineBillingState; requestedQty: number }, ctx: { companyId: string; customerId: string }): string | null` — mensajes exactos: otra empresa o cliente → `"La línea del presupuesto {number} no corresponde a este cliente"`; estado ≠ ACCEPTED → `"El presupuesto {number} no está aceptado: quitá esa línea o reabrí el presupuesto con una nueva versión"`; FIXED con `requestedQty` > pendiente → `"La cantidad supera lo pendiente del presupuesto {number} ({pendiente})"`.
  - `QuoteStatus` = tipo de Prisma (`@/generated/prisma`).

- [ ] **Step 1: Tests que fallan:**
  - `pending of fixed line` (12, 8 → 4); `pending of consumption line is null`; `pending tolerates float noise` (12, 11.9999999 → 0).
  - `quote with consumption line never fully invoiced`; `fixed-only quote fully invoiced`.
  - `accepted becomes completed when fully invoiced`; `auto-completed reopens when invoice cancelled` (COMPLETED, false, incompleto → ACCEPTED); `manually closed stays completed` (COMPLETED, true, incompleto → COMPLETED); `expired stays expired`.
  - `prorates discount amount` (100, 1, 12 → 8.33); `no discount gives null`.
  - `rejects line from other customer`; `rejects line from other company`; `rejects quote not accepted`; `rejects quantity above pending` (pendiente 1, pide 2); `allows any quantity on consumption line` (pide 37.5 → null); `allows exact pending` (pendiente 4, pide 4 → null).
- [ ] **Step 2: Correr.** `npx vitest run src/modules/commercial/shared/quote-invoicing.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar** las funciones de Produces.
- [ ] **Step 4: Verificar.** Mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(commercial): lógica de pendientes y estado al facturar presupuestos`.

---

### Task 4: Facturas vinculadas a líneas de presupuesto en el servidor

**Files:**
- Create: `src/modules/commercial/shared/quote-invoicing.server.ts` (`import 'server-only'`)
- Modify: `src/modules/commercial/features/sales/features/invoices/shared/validators.ts` (`quoteLineId` en `invoiceLineSchema` y en las líneas de `createInvoiceSchema`)
- Modify: `src/modules/commercial/features/sales/features/invoices/list/actions.server.ts` (`createInvoice`, `updateInvoice`, `confirmInvoice`, `cancelInvoice`, `getInvoiceById`)
- Test: `src/modules/commercial/features/sales/features/invoices/shared/validators.test.ts` (crear o extender)

**Interfaces:**
- Consumes: `quoteLineInvoiceError`, `nextQuoteStatusAfterInvoicing`, `pendingToInvoice` (Task 3).
- Produces:
  - Validador: `quoteLineId: z.string().uuid().optional().or(z.literal(''))` (form) / server transforma `''` → `null`.
  - `type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]`
  - `assertQuoteLinesInvoiceable(db: Tx | typeof prisma, ctx: { companyId: string; customerId: string }, lines: Array<{ quoteLineId: string | null; quantity: number }>): Promise<void>` — agrupa por `quoteLineId` (la misma línea dos veces en una factura → error `"La misma línea de presupuesto está cargada dos veces"`), carga líneas + presupuesto y lanza `Error(quoteLineInvoiceError(...))` al primer problema.
  - `applyQuoteInvoicing(tx: Tx, ctx: { companyId: string; customerId: string }, lines: Array<{ quoteLineId: string | null; quantity: number }>, direction: 1 | -1): Promise<void>` — con `direction = 1` primero llama `assertQuoteLinesInvoiceable(tx, …)`; luego `invoicedQty` increment/decrement por línea y `quote.status` = `nextQuoteStatusAfterInvoicing(...)` para cada presupuesto tocado.
  - `getInvoiceById(...).lines[i].quoteLineId: string | null`.

- [ ] **Step 1: Test que falla** en `validators.test.ts`: `createInvoiceSchema keeps quoteLineId` (uuid → mismo valor) y `empty quoteLineId becomes null`.
- [ ] **Step 2: Correr.** `npx vitest run src/modules/commercial/features/sales/features/invoices/shared/validators.test.ts` — Expected: FAIL.
- [ ] **Step 3: Validadores + helper server-only.**
- [ ] **Step 4: Integrar en actions:**
  - `createInvoice` / `updateInvoice`: antes de la transacción, `assertQuoteLinesInvoiceable(prisma, { companyId, customerId }, lines)` solo si alguna línea trae `quoteLineId`; guardar `quoteLineId` en `linesData`.
  - `confirmInvoice`: dentro de la transacción y solo si `!isND && !isNC`, `applyQuoteInvoicing(tx, …, invoice.lines, 1)`.
  - `cancelInvoice`: dentro de la transacción, si `wasConfirmed` y es factura (no ND/NC), `applyQuoteInvoicing(tx, …, invoice.lines, -1)`.
  - `getInvoiceById`: devolver `quoteLineId`.
  - Líneas sin `quoteLineId` se ignoran en todos los casos.
- [ ] **Step 5: Verificar.** Test del Step 1 → PASS; `npm test` → verde; tsc ≤ 202.
- [ ] **Step 6: Commit** `feat(invoices): líneas vinculadas a presupuestos, contadas al confirmar y devueltas al anular`.

---

### Task 5: Panel "Pendiente de presupuestos aceptados" y flujo "Facturar" unificado

**Files:**
- Create: `src/modules/commercial/features/sales/features/invoices/create/actions.server.ts` (`getCustomerPendingQuoteLines`)
- Create: `src/modules/commercial/features/sales/features/invoices/create/components/_QuotePendingPanel.tsx`
- Create: `src/modules/commercial/features/sales/features/invoices/shared/quote-line-to-invoice.ts` (+ `.test.ts`)
- Modify: `src/modules/commercial/features/sales/features/invoices/create/components/_InvoiceForm.tsx` (render del panel; `quoteLineId` oculto por línea; eliminar `quoteConversionRef` y la llamada a `updateQuoteAfterInvoice`)
- Modify: `src/modules/commercial/features/quotes/list/actions.server.ts` (`convertQuoteToInvoiceData` devuelve `quoteLineId` y descuento prorrateado por línea; `getQuoteLinesForConversion` usa `pendingToInvoice`; borrar `updateQuoteAfterInvoice` si queda sin usos)
- Modify: `src/modules/commercial/features/quotes/detail/components/_QuoteConversionModal.tsx` (líneas a consumo: cantidad libre, sin tope, valor inicial vacío)
- Modify: `src/modules/commercial/features/sales/features/invoices/edit/EditInvoice.tsx` (initialData con `quoteLineId`)

**Interfaces:**
- Consumes: `pendingToInvoice`, `prorateDiscountAmount` (Task 3); `quoteLineToInvoicePrice(net, vatRate, voucherType)` (parte 2, `commercial/shared/exchange-difference.ts`); `quoteLineId` en el form (Task 4).
- Produces:
  - `getCustomerPendingQuoteLines(customerId: string): Promise<PendingQuoteLine[]>` — permiso `'commercial.invoices'`/`create`; presupuestos `ACCEPTED` de la empresa con `contractorId = customerId`; solo líneas con pendiente `> 0` o a consumo.
  - `type PendingQuoteLine = { quoteLineId: string; quoteId: string; quoteNumber: string; quoteVersion: number; currency: Currency; hasGlobalDiscount: boolean; productId: string; description: string; billingMode: 'FIXED' | 'CONSUMPTION'; quantity: number; invoicedQty: number; pending: number | null; unitPrice: number; vatRate: number; discountPercent: number | null; discountAmount: number | null }` (todo Number).
  - `pendingLineToInvoiceLine(line: PendingQuoteLine, voucherType: string): { quoteLineId; productId; description; quantity: string; unitPrice: string; vatRate: string; discountPercent: string; discountAmount: string }` — cantidad = pendiente (FIXED) o `''` (consumo); precio vía `quoteLineToInvoicePrice`; `discountAmount` = `prorateDiscountAmount(amount, pending, quantity)` como string o `''`.
  - `pendingLineBlocker(line: PendingQuoteLine, invoice: { currency: 'ARS' | 'USD'; hasLines: boolean; quoteLineIds: string[] }): string | null` — `"Moneda no admitida"` si EUR/GBP; `"Ya está en la factura"` si su id ya está; `"La factura está en {moneda}"` si hay líneas y la moneda difiere.

- [ ] **Step 1: Tests que fallan** en `quote-line-to-invoice.test.ts`: `fixed line uses pending quantity`; `consumption line leaves quantity empty`; `type B grosses up price` (net 45, IVA 21, FACTURA_B → "54.45"); `prorates discount amount by pending` (descuento 120 sobre 12, pendiente 4 → "40"); `blocks EUR quote`; `blocks line already in invoice`; `blocks currency mismatch when invoice has lines`; `allows any currency on empty invoice`.
- [ ] **Step 2: Correr.** `npx vitest run src/modules/commercial/features/sales/features/invoices/shared/quote-line-to-invoice.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar** helpers puros y la action.
- [ ] **Step 4: UI.** Panel (`useQuery(['pending-quote-lines', customerId])`, visible con cliente elegido, en crear y en editar borrador): tarjeta "Pendiente de presupuestos aceptados" agrupada por presupuesto ("PRE-0007 · v2"), aviso de descuento global no trasladado cuando `hasGlobalDiscount`, por línea descripción, precio, "8 de 12" / "A consumo" y botón **Agregar** (deshabilitado con el texto de `pendingLineBlocker`). Agregar: si la factura no tiene líneas, setea `currency` del presupuesto; `append(pendingLineToInvoiceLine(...))`. Badge "Presupuesto PRE-0007" en la línea de factura que tiene `quoteLineId`. Flujo "Facturar" del presupuesto: `sessionStorage` lleva `quoteLineId` por línea; `onSubmit` ya no llama `updateQuoteAfterInvoice`.
- [ ] **Step 5: Verificar.** Test → PASS; `npm test` verde; tsc ≤ 202; `grep -rn "updateQuoteAfterInvoice" src` → sin usos.
- [ ] **Step 6: Commit** `feat(invoices): panel de pendientes de presupuestos y facturar con vínculo a la línea`.

---

### Task 6: Nueva versión, Finalizar e historial

**Files:**
- Create: `src/modules/commercial/features/quotes/shared/quote-versions.ts` (+ `.test.ts`)
- Create: `src/modules/commercial/features/quotes/versions/actions.server.ts`, `versions/index.ts`
- Create: `src/modules/commercial/features/quotes/versions/components/_QuoteVersionDialog.tsx`, `_QuoteVersionHistory.tsx`, `_FinalizeQuoteButton.tsx`
- Modify: `src/modules/commercial/features/quotes/detail/QuoteDetail.tsx`, `detail/components/_QuoteStatusActions.tsx`

**Interfaces:**
- Consumes: `computeQuoteAmounts` (Task 1); `nextQuoteStatusAfterInvoicing` (Task 3).
- Produces:
  - `type VersionLineChange = { lineId: string; addQuantity: number; newUnitPrice: number | null }`
  - `type QuoteVersionSnapshotLine = { id; productId; description; billingMode; quantity; unitPrice; vatRate; discountPercent; discountAmount; subtotal; vatAmount; total; invoicedQty }` (Number)
  - `amendmentError(lines: Array<{ id: string; billingMode: 'FIXED'|'CONSUMPTION' }>, changes: VersionLineChange[]): string | null` — mensajes: sin cambios efectivos → `"Indicá al menos un cambio de cantidad o precio"`; `addQuantity` < 0 o precio < 0 → `"Los valores no pueden ser negativos"`; `addQuantity` > 0 en línea a consumo → `"Las líneas a consumo no tienen cantidad"`; línea desconocida → `"Línea no encontrada"`.
  - `applyAmendment(lines: QuoteVersionSnapshotLine[], changes: VersionLineChange[]): QuoteVersionSnapshotLine[]` — suma cantidad, reemplaza precio, recalcula importes con `calculateQuoteLineAmounts`.
  - `describeVersionChanges(before: QuoteVersionSnapshotLine[], after: QuoteVersionSnapshotLine[]): Array<{ description: string; quantity?: { from: number; to: number }; unitPrice?: { from: number; to: number } }>`
  - Actions: `createQuoteVersion(quoteId: string, input: { changes: VersionLineChange[]; reason?: string })` — `'commercial.quotes'`/`update`; estado ACCEPTED o COMPLETED; en una transacción: `QuoteVersion` con `version = quote.version` y snapshot actual, aplica cambios a `QuoteLine`, recalcula totales del presupuesto con `computeQuoteAmounts` (mismo descuento global), `version + 1`, `closedManually = false`, `status = nextQuoteStatusAfterInvoicing('ACCEPTED', false, líneas nuevas)`. `finalizeQuote(quoteId: string)` — `update`; solo ACCEPTED → `COMPLETED`, `closedManually = true`. `getQuoteVersions(quoteId: string): Promise<Array<{ version; createdAt: string; createdBy: string; reason: string | null; total: number; lines: QuoteVersionSnapshotLine[]; changes: ReturnType<typeof describeVersionChanges> }>>` — `view`; `changes` contra la versión siguiente (o el estado actual para la última).

- [ ] **Step 1: Tests que fallan** en `quote-versions.test.ts`: `renewal adds 12 months at new price` (12×560, invoiced 12; add 12, precio 600 → quantity 24, unitPrice 600, subtotal 14400); `price change only keeps quantity`; `rejects empty amendment`; `rejects quantity on consumption line`; `rejects negative values`; `describes quantity and price changes` (from/to exactos).
- [ ] **Step 2: Correr.** `npx vitest run src/modules/commercial/features/quotes/shared/quote-versions.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar** lógica pura y actions.
- [ ] **Step 4: UI.** Botón "Nueva versión" (ACCEPTED/COMPLETED, `hasPermission('commercial.quotes','update')`) abre diálogo con una fila por línea: descripción, facturado/cantidad, "Agregar cantidad" (solo fijas), "Precio nuevo" (placeholder con el actual), "Motivo"; aviso "La nueva versión queda aceptada y el precio nuevo rige para lo que se facture desde ahora". Botón "Finalizar" (ACCEPTED) con AlertDialog: "El presupuesto se cierra aunque queden ítems pendientes; las líneas a consumo dejan de ofrecerse al facturar". Sección "Historial de versiones" (solo si hay versiones): versión, fecha `DD/MM/YYYY HH:mm`, motivo, cambios "Abono mensual: cantidad 12 → 24, precio USD 560 → USD 600". Invalidar queries y `router.refresh()` al guardar.
- [ ] **Step 5: Verificar.** Test → PASS; `npm test` verde; tsc ≤ 202.
- [ ] **Step 6: Commit** `feat(quotes): versiones de presupuestos aceptados, finalizar e historial`.

---

### Task 7: Documentación

**Files:**
- Modify: `docs/modules/commercial.md`, `docs/architecture/data-model.md`
- Modify: `src/modules/help/features/guide/components/_CommercialGuide.tsx` (presupuestos: líneas a consumo, nueva versión, finalizar; facturas: panel de pendientes)

- [ ] **Step 1:** Documentar modelo (`QuoteLineBillingMode`, `Quote.version/closedManually`, `QuoteVersion`, `SalesInvoiceLine.quoteLineId`), flujo de conteo (confirmar suma, anular resta), vencimiento solo de enviados, descuentos al facturar por partes.
- [ ] **Step 2:** Guía de usuario: el caso Meyro paso a paso (cargar abono 12 meses + horas a consumo; facturar el mes desde la factura; renovar con nueva versión).
- [ ] **Step 3: Verificar.** `npm test` verde; `npm run lint 2>&1 | tail -3` sin errores nuevos en archivos tocados; tsc ≤ 202.
- [ ] **Step 4: Commit** `docs: presupuestos a consumo, versiones y pendientes al facturar`.
