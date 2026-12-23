# Resumen bancario con IA y OP / recibos desde movimientos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Subir el resumen del banco (PDF o foto, hasta 8 hojas), leerlo con la IA de la empresa hoja por hoja, conciliarlo con los movimientos, y generar órdenes de pago y recibos desde movimientos existentes sin duplicar saldo ni asientos.

**Architecture:** Lectura por hoja en `src/shared/lib/document-ai` (esquema, prompt, preparación por hoja). Lógica pura del resumen (unión, saldos, cruce, destino) en `treasury/features/bank-statements/lib`. Reglas de "movimiento libre", reserva y toma del movimiento (con reversión del asiento propio) en `treasury/shared/bank-movement-usage`, usadas por OP, recibos, resumen y la tabla de movimientos. La confirmación de OP/recibo toma el movimiento en vez de crear uno.

**Tech Stack:** Next.js 16, React 19, Prisma 7 (PostgreSQL), Zod 4, React Hook Form, React Query, shadcn/ui, vitest, moment, unpdf, @anthropic-ai/sdk.

**Spec:** `docs/superpowers/specs/2026-12-22-resumen-bancario-y-pagos-desde-movimientos-design.md` (extiende la sección 5 de `docs/superpowers/specs/2026-12-21-carga-de-comprobantes-con-ia-design.md`; leer ambas).

## Global Constraints

- Rama `feat/ai-bank-statements` (sale de `feat/ai-company-settings`). Migraciones solo contra la base `contable_ai`.
- CLAUDE.md: sin `any`; `logger`, nunca `console`; client components con prefijo `_` y < 200 líneas; AlertDialog; Decimal → `Number()` antes del cliente; moment para fechas; `checkPermission` en cada action, `PermissionGuard` en páginas, `usePermissions` en cliente.
- La empresa sale siempre de `getActiveCompanyId()`; toda query filtra por `companyId`.
- IA: configuración de la empresa (`loadDocumentAiSettings` + `resolveDocumentAiConfig`). **Nunca** se usa otro modelo o proveedor sin autorización en pantalla; la autorización vale para las hojas que faltan del mismo resumen. Claves nunca al cliente ni a logs.
- Máximo **8 hojas** por resumen; mismo límite de tamaño y tipos que facturas (`MAX_DOCUMENT_BYTES`, PDF/JPG/PNG/WEBP). Una imagen = 1 hoja.
- Cruce: mismo importe y sentido, **±5 días** (`MATCH_WINDOW_DAYS = 5`), uno a uno, gana la fecha más cercana, la referencia desempata; empate → decide el usuario.
- Movimiento libre: de la empresa, cuenta **ARS**, sin `paymentOrderId` ni `receiptId`, sin cheque, sin reserva de un borrador ajeno.
- Egresos que generan OP: `WITHDRAWAL`, `TRANSFER_OUT`, `DEBIT`. Ingresos que generan recibo: `DEPOSIT`, `TRANSFER_IN`.
- Asiento propio del movimiento al tomarlo: contabilizado → contraasiento **con la fecha del movimiento**; borrador → se elimina; período cerrado (`lockedUntilDate` ≥ fecha) → no se confirma.
- Textos fijos (verbatim):
  - "El resumen tiene {N} hojas; el máximo es 8."
  - "Se va a revertir el asiento N° {n} del movimiento"
  - "El asiento N° {n} del movimiento es de un período cerrado; no se puede revertir"
  - "El movimiento bancario cambió mientras se preparaba el documento: recargá la página"
  - "Los movimientos de la cuenta cambiaron mientras revisabas. Actualizá el resumen."
  - "Solo se pueden usar movimientos de cuentas en pesos"
  - "El movimiento ya está vinculado a un documento"
  - "El movimiento es de un cheque: se gestiona desde Cheques"
  - "El movimiento está reservado por {fullNumber} (borrador)"
  - "El movimiento ya está tomado por otro documento"
  - "Un pago con movimiento bancario tiene que ser una transferencia"
- Commits en español, estilo convencional, terminando con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Verificación antes de cada commit: `npx vitest run` completo verde; `npx tsc --noEmit -p . --incremental false 2>&1 | grep -c 'error TS'` = **189** (base), ninguno en archivos tocados; eslint limpio en archivos tocados.

## Review Focus

1. Dos borradores intentan el mismo movimiento (dos pestañas, o B1 sobre un movimiento ya reservado): el segundo recibe "El movimiento ya está tomado por otro documento" y nada queda a medias (test en Task 3).
2. Resumen de diciembre–enero con fechas impresas "DD/MM": cada renglón toma el año correcto (test en Task 8).
3. Movimiento cuyo asiento propio está en un período cerrado: confirmar la OP falla con el mensaje fijo y no cambia nada (test en Task 2).
4. Subir dos veces el mismo resumen: todo aparece "ya cargado en otro resumen" y aplicar no crea nada (tests en Tasks 8 y 9).
5. Importes impresos al estilo argentino ("1.234.567,89", "-1.234,56", "1.234,56-", "(1.234,56)"): se leen con el signo correcto (test en Task 7).

---

### Task 1: Modelo de datos, enlace de asientos viejos y asiento de movimientos manuales

**Files:**
- Modify: `prisma/schema.prisma` (modelos `BankMovement`, `PaymentOrderPayment`, `ReceiptPayment`, `BankAccount`, `Company`, `JournalEntry`; nuevo `BankStatement` y enum)
- Create: `prisma/migrations/<timestamp>_bank_statements_and_movement_usage/migration.sql` (generada + SQL de enlace agregado a mano al final)
- Create: `src/modules/commercial/features/treasury/features/bank-movements/lib/journal-entry.server.ts`
- Modify: `src/modules/commercial/features/treasury/features/bank-movements/actions.server.ts` (mover `createJournalEntryForBankMovement` al archivo nuevo; `createBankMovement` guarda `journalEntryId`)
- Modify: `src/modules/commercial/features/treasury/features/bank-movements/lib/import-export.server.ts` (`checkPermission`)
- Test: `src/modules/commercial/features/treasury/features/bank-movements/lib/journal-entry.server.test.ts`, `.../bank-movements/lib/import-export.server.test.ts`

**Interfaces:**
- Produces (Prisma):
  - `enum BankMovementPendingDocument { PAYMENT_ORDER RECEIPT }` → `@@map("bank_movement_pending_document")`.
  - `BankMovement`: `statementId String? @db.Uuid` (→ `BankStatement`, `onDelete: SetNull`), `journalEntryId String? @unique @db.Uuid` (→ `JournalEntry`, `onDelete: SetNull`), `pendingDocument BankMovementPendingDocument?`, `counterpartyTaxId String?`; relaciones inversas `paymentOrderPayment PaymentOrderPayment?`, `receiptPayment ReceiptPayment?`.
  - `PaymentOrderPayment.bankMovementId String? @unique @db.Uuid` y `ReceiptPayment.bankMovementId String? @unique @db.Uuid` (→ `BankMovement`, `onDelete: SetNull`).
  - `model BankStatement { id, companyId, bankAccountId, periodFrom DateTime?, periodTo DateTime?, openingBalance Decimal? @db.Decimal(15,2), closingBalance Decimal? @db.Decimal(15,2), balanceConfirmed Boolean @default(false), fileKey String, fileName String, createdBy String, createdAt; movements BankMovement[]; @@index([companyId, bankAccountId]); @@map("bank_statements") }` (snake_case en `@map` como el resto).
- Produces (TS): `createJournalEntryForBankMovement(input: BankMovementEntryInput, tx: PrismaTransactionClient): Promise<{ id: string; number: number } | null>` en `journal-entry.server.ts` — misma entrada que hoy (`companyId, date, description, amount, isIncome, bankAccountId, counterpartAccountId, bankName, accountNumber`), devuelve `null` si no hay configuración contable. Exporta también `type BankMovementEntryInput`.

- [ ] **Step 1:** Escribir `journal-entry.server.test.ts`: `'devuelve id y número del asiento creado'` (tx falso: `accountingSettings.findUnique` → `{ lastEntryNumber: 41 }`; espera `{ id, number: 42 }` y líneas debe/haber como hoy para ingreso y egreso) y `'sin configuración contable devuelve null y no crea asiento'`. Escribir en `import-export.server.test.ts`: `'importar movimientos verifica el permiso de crear'` (mock de `checkPermission`; espera llamada con `('commercial.treasury.bank-accounts', 'create', { redirect: true })` antes de leer el archivo).
- [ ] **Step 2:** `npx vitest run src/modules/commercial/features/treasury/features/bank-movements` → FAIL (módulo no existe / permiso no llamado).
- [ ] **Step 3:** Crear `journal-entry.server.ts` moviendo la función tal cual y devolviendo `{ id, number }`; `createBankMovement` guarda `journalEntryId` del resultado en el movimiento recién creado (misma transacción). Agregar `checkPermission` al inicio de `importBankMovementsFromExcel`.
- [ ] **Step 4:** Editar el schema y correr `npx prisma migrate dev --create-only --name bank_statements_and_movement_usage` con `DATABASE_URL` de `contable_ai`. Agregar al final del SQL el enlace de asientos viejos: para cada `bank_movements` con `journal_entry_id` nulo, candidatos = `journal_entries` de la misma empresa con `description = 'Mov. bancario - ' || bm.description || ' (' || ba.bank_name || ' - ' || ba.account_number || ')'`, `date::date = bm.date::date`, alguna línea con `debit = bm.amount` o `credit = bm.amount`, y no enlazados a otro movimiento. Se enlaza **solo** si el movimiento tiene exactamente un candidato **y** ese asiento es candidato de exactamente un movimiento (CTE con `count(*) over (partition by ...)`). Luego `npx prisma migrate dev` y `npm run db:generate`.
- [ ] **Step 5:** Verificar: `npx vitest run src/modules/commercial/features/treasury/features/bank-movements` → PASS; consulta en `contable_ai`: `select count(*) from bank_movements where journal_entry_id is not null` > 0 si había movimientos manuales con asiento (anotar el número en el reporte).
- [ ] **Step 6:** Commit `feat(treasury): modelo de resumen bancario y uso de movimientos`.

---

### Task 2: Reglas de movimiento libre y toma del movimiento con reversión del asiento propio

**Files:**
- Create: `src/modules/commercial/features/treasury/shared/bank-movement-usage/types.ts` (cliente-seguro)
- Create: `src/modules/commercial/features/treasury/shared/bank-movement-usage/rules.ts` (puro)
- Create: `src/modules/commercial/features/treasury/shared/bank-movement-usage/usage.server.ts`
- Modify: `src/modules/accounting/features/integrations/commercial/index.ts` (`reverseJournalEntryForDocument` acepta `date?: Date`)
- Test: `.../bank-movement-usage/rules.test.ts`, `.../bank-movement-usage/usage.server.test.ts`

**Interfaces:**
- Consumes: modelo de Task 1.
- Produces (`types.ts`):
  - `type MovementDirection = 'OUTGOING' | 'INCOMING'`
  - `type MovementDocumentKind = 'PAYMENT_ORDER' | 'RECEIPT'`
  - `type MovementChoices = Record<string, string>` (paymentId → movementId)
  - `interface MovementCandidate { id: string; date: Date; description: string; amount: number; fromStatement: boolean; ownEntryNumber: number | null }`
  - `interface MovementPrefill { movementId: string; bankAccountId: string; amount: number; date: Date; description: string; suggestedPartyId: string | null; ownEntryNumber: number | null }`
- Produces (`rules.ts`):
  - `OUTGOING_DOCUMENT_TYPES = ['WITHDRAWAL', 'TRANSFER_OUT', 'DEBIT'] as const`, `INCOMING_DOCUMENT_TYPES = ['DEPOSIT', 'TRANSFER_IN'] as const`, `MATCH_WINDOW_DAYS = 5`
  - `interface MovementUsageFacts { currency: string; type: BankMovementType; paymentOrderId: string | null; receiptId: string | null; hasCheck: boolean; reservedBy: { paymentId: string; fullNumber: string } | null }`
  - `movementBlocker(facts: MovementUsageFacts, direction: MovementDirection, ownPaymentIds?: string[]): string | null` — en este orden: moneda ≠ `'ARS'` → "Solo se pueden usar movimientos de cuentas en pesos"; vinculado → "El movimiento ya está vinculado a un documento"; cheque → "El movimiento es de un cheque: se gestiona desde Cheques"; tipo fuera de la lista del sentido → OUTGOING: "Solo los egresos (extracción, transferencia enviada o débito) pueden generar una orden de pago", INCOMING: "Solo los ingresos (depósito o transferencia recibida) pueden generar un recibo"; reservado por un pago que no está en `ownPaymentIds` → "El movimiento está reservado por {fullNumber} (borrador)"; si no, `null`.
  - `directionOf(kind: MovementDocumentKind): MovementDirection`
  - `splitReceiptMovements(payments: { paymentMethod: string; bankAccountId: string | null; amount: number; bankMovementId: string | null }[], movements: { id: string; bankAccountId: string; amount: number; type: BankMovementType }[]): { created: string[]; reused: string[] }` — `reused`: los que son `bankMovementId` de algún pago, y los que sobran; `created`: los `DEPOSIT` que se emparejan uno a uno con pagos que mueven fondos (`FUNDS_MOVING_PAYMENT_METHODS`) con cuenta, sin `bankMovementId`, misma cuenta e importe.
- Produces (`usage.server.ts`, todo recibe `tx: PrismaTransactionClient`):
  - `loadMovementUsage(tx, companyId, movementId): Promise<MovementUsage | null>` — `MovementUsage = MovementUsageFacts & { id; bankAccountId; amount: Prisma.Decimal; date: Date; description: string; journalEntry: { id: string; number: number; status: JournalEntryStatus } | null }`. `reservedBy` sale del `PaymentOrderPayment`/`ReceiptPayment` con ese `bankMovementId` cuyo documento está en `DRAFT`.
  - `findMatchingFreeMovements(tx, args: { companyId: string; bankAccountId: string; amount: Prisma.Decimal; direction: MovementDirection; date: Date }): Promise<MovementCandidate[]>` — libres según `movementBlocker`, mismo importe, tipo del sentido, ±`MATCH_WINDOW_DAYS`, ordenados por cercanía de fecha.
  - `claimMovementForDocument(tx, args: { companyId: string; userId: string; movementId: string; paymentId: string; document: { kind: MovementDocumentKind; id: string; fullNumber: string }; expected: { bankAccountId: string; amount: Prisma.Decimal } }): Promise<void>` — re-verifica (bloqueador con `ownPaymentIds = [paymentId]`, misma cuenta, mismo importe; si no: `Error("El movimiento bancario cambió mientras se preparaba el documento: recargá la página")`); si tiene asiento propio: si `POSTED` y `accountingSettings.lockedUntilDate` ≥ fecha del movimiento → `Error("El asiento N° {n} del movimiento es de un período cerrado; no se puede revertir")`, si no `reverseJournalEntryForDocument({ entryId, companyId, userId, description: \`Reversión del asiento del movimiento: se registra con ${fullNumber}\`, date: movimiento.date }, tx)`; luego `updateMany where { id, paymentOrderId: null, receiptId: null }` con `{ paymentOrderId | receiptId, journalEntryId: null, pendingDocument: null, reconciled: true, reconciledAt: now, reconciledBy: userId }` (count ≠ 1 → mismo error de "cambió"), y el pago queda con `bankMovementId = movementId`. **No toca el saldo.**
- `reverseJournalEntryForDocument(input: { entryId; companyId; userId; description; date?: Date }, tx)`: el contraasiento usa `date ?? now`; sin `date` se comporta igual que hoy.

- [ ] **Step 1:** `rules.test.ts`: un caso por cada mensaje de `movementBlocker` (en el orden pinned) + `'libre devuelve null'` + `'reservado por un pago propio no bloquea'`; `splitReceiptMovements`: `'el depósito creado por el recibo se contramueve'`, `'el movimiento tomado por un pago se libera'`, `'el depósito vinculado a mano se libera'`, `'dos pagos iguales a la misma cuenta emparejan uno a uno'`.
- [ ] **Step 2:** `usage.server.test.ts` (tx falso): `'toma el movimiento sin cambiar el saldo'` (espera `bankAccount.update` no llamado, `updateMany` con `paymentOrderId` y `reconciled: true`); `'asiento contabilizado se revierte con la fecha del movimiento'` (espera `reverseJournalEntryForDocument` con `date` = fecha del movimiento); `'asiento en borrador se elimina'` (delegado al helper: espera la llamada y `journalEntryId: null`); `'período cerrado no confirma y no toca nada'` (`lockedUntilDate` = fecha del movimiento → rechaza con "El asiento N° 123 del movimiento es de un período cerrado; no se puede revertir", ni `updateMany` ni reversión); `'importe distinto o movimiento tomado: mensaje de recargar'`; `'findMatchingFreeMovements respeta ±5 días y el sentido'` (verifica el `where` de `findMany`: `date gte/lte`, `type in`, `amount`, `paymentOrderId: null, receiptId: null`, `check: null`). En `src/modules/accounting/features/integrations/commercial`: `'el contraasiento usa la fecha recibida'`.
- [ ] **Step 3:** `npx vitest run src/modules/commercial/features/treasury/shared/bank-movement-usage src/modules/accounting/features/integrations` → FAIL.
- [ ] **Step 4:** Implementar `types.ts`, `rules.ts`, `usage.server.ts` y el parámetro `date`.
- [ ] **Step 5:** Mismos tests → PASS; suite completa verde.
- [ ] **Step 6:** Commit `feat(treasury): reglas para usar un movimiento bancario existente`.

---

### Task 3: OP y recibo que usan un movimiento existente (servidor)

**Files:**
- Modify: `src/modules/commercial/features/treasury/shared/validators.ts` (`basePaymentFields`)
- Modify: `src/modules/commercial/features/treasury/features/payment-orders/actions.server.ts` (`createPaymentOrder`, `updatePaymentOrder`, `confirmPaymentOrder`)
- Modify: `src/modules/commercial/features/treasury/features/receipts/actions.server.ts` (`createReceipt`, su edición si existe, `confirmReceipt`, `cancelReceipt`)
- Create: `src/modules/commercial/features/treasury/shared/bank-movement-usage/reserve.server.ts`
- Test: `.../bank-movement-usage/reserve.server.test.ts`, `.../payment-orders/confirm-with-movement.test.ts`, `.../receipts/confirm-with-movement.test.ts`, `.../receipts/cancel-with-movement.test.ts`, y casos nuevos en el test de validators si existe (si no, `.../shared/validators.test.ts`)

**Interfaces:**
- Consumes: Task 2 (`movementBlocker`, `loadMovementUsage`, `claimMovementForDocument`, `splitReceiptMovements`, `MovementChoices`).
- Produces:
  - `basePaymentFields.bankMovementId: z.string().uuid('Movimiento inválido').optional().nullable()`; refine en ambos esquemas de pago: con `bankMovementId`, `paymentMethod` debe ser `'TRANSFER'` ("Un pago con movimiento bancario tiene que ser una transferencia") y `bankAccountId` obligatorio.
  - `assertMovementReservable(tx, args: { companyId: string; movementId: string; kind: MovementDocumentKind; bankAccountId: string; amount: Prisma.Decimal; ownPaymentIds: string[] }): Promise<void>` en `reserve.server.ts` — lanza `UserFacingError` con el mensaje de `movementBlocker`, o "El movimiento bancario cambió mientras se preparaba el documento: recargá la página" si cuenta o importe no coinciden. Un `P2002` de Prisma sobre `bank_movement_id` al guardar → `UserFacingError("El movimiento ya está tomado por otro documento")`.
  - `confirmPaymentOrder(paymentOrderId: string, movementChoices: MovementChoices = {})` y `confirmReceipt(receiptId: string, movementChoices: MovementChoices = {})`: por cada pago con cuenta y método que mueve fondos, `movementId = payment.bankMovementId ?? movementChoices[payment.id]`; con `movementId` → `claimMovementForDocument` (sin crear movimiento ni tocar saldo); sin él → comportamiento actual. Un `movementChoices` cuyo `paymentId` no es del documento → `Error`. El asiento del documento se genera como hoy.
  - `cancelReceipt`: selecciona **todos** los movimientos vinculados al recibo (sin filtrar por tipo) y los pagos con `bankMovementId`; `splitReceiptMovements` decide: `created` → contramovimiento como hoy; `reused` → `receiptId: null`, `pendingDocument: 'RECEIPT'`, sin contramovimiento y sin tocar saldo; los `ReceiptPayment.bankMovementId` del recibo pasan a `null`.
  - Borrar un borrador libera el movimiento solo (la fila del pago se borra; no hace falta código).

- [ ] **Step 1:** Tests de validators: `'pago con movimiento exige transferencia'`, `'pago con movimiento exige cuenta'`.
- [ ] **Step 2:** `reserve.server.test.ts`: `'reservar un movimiento libre pasa'`, `'reservado por otro borrador: mensaje con su número'`, `'el propio borrador puede volver a guardarlo (edición)'`, `'importe distinto: mensaje de recargar'`.
- [ ] **Step 3:** `confirm-with-movement.test.ts` (OP y recibo, prisma/tx falsos al estilo de los tests existentes del módulo): `'pago con movimiento vinculado no crea movimiento ni cambia saldo'` (espera `bankMovement.create` y `bankAccount.update` no llamados, `claimMovementForDocument` llamado con `paymentId` y `expected.amount`); `'elección de B2 toma el movimiento elegido'`; `'pago sin movimiento sigue creando uno'`; `'elección con paymentId ajeno falla'`; `'dos borradores con el mismo movimiento: el segundo recibe "El movimiento ya está tomado por otro documento"'` (create con `P2002`).
- [ ] **Step 4:** `cancel-with-movement.test.ts`: `'anular recibo con movimiento tomado lo libera sin contramovimiento'`, `'anular recibo vinculado a mano lo libera'`, `'anular recibo que creó su depósito sigue contramoviendo'`.
- [ ] **Step 5:** `npx vitest run src/modules/commercial/features/treasury` → FAIL en los nuevos.
- [ ] **Step 6:** Implementar. Dentro de las transacciones de create/update se llama `assertMovementReservable` antes de crear los pagos (`ownPaymentIds` = pagos actuales del borrador en update).
- [ ] **Step 7:** Tests del módulo → PASS; suite completa verde; tsc 189.
- [ ] **Step 8:** Commit `feat(treasury): órdenes de pago y recibos con movimiento bancario existente`.

---

### Task 4: Ofrecer un movimiento existente al confirmar (B2)

**Files:**
- Create: `src/modules/commercial/features/treasury/shared/bank-movement-usage/actions.server.ts`
- Create: `src/modules/commercial/features/treasury/shared/components/_MovementChoiceDialog.tsx`
- Modify: `src/modules/commercial/features/treasury/features/payment-orders/list/components/_PaymentOrdersTable.tsx`, `src/modules/commercial/features/treasury/features/receipts/list/components/_ReceiptsTable.tsx`
- Test: `.../bank-movement-usage/actions.server.test.ts`, `.../shared/components/movement-choice.test.ts`

**Interfaces:**
- Consumes: Task 2 (`findMatchingFreeMovements`, tipos), Task 3 (`confirmPaymentOrder(id, choices)`, `confirmReceipt(id, choices)`).
- Produces:
  - `interface PaymentMovementOptions { paymentId: string; amount: number; bankLabel: string; candidates: MovementCandidate[] }` (en `types.ts`).
  - `getConfirmationMovementOptions(kind: MovementDocumentKind, documentId: string): Promise<ActionResult<PaymentMovementOptions[]>>` — permiso `approve` del módulo del documento (`commercial.treasury.payment-orders` / `commercial.treasury.receipts`); documento en `DRAFT` de la empresa; solo pagos con cuenta ARS, método que mueve fondos y sin `bankMovementId`; se omiten los pagos sin candidatos.
  - `isMovementChoiceComplete(options: PaymentMovementOptions[], choices: Record<string, string | 'NEW'>): boolean` y `toMovementChoices(choices): MovementChoices` (descarta `'NEW'`) en `.../shared/components/movement-choice.ts` (puro, para testear).
  - `_MovementChoiceDialog` props: `{ open: boolean; options: PaymentMovementOptions[]; busy: boolean; onConfirm: (choices: MovementChoices) => void; onCancel: () => void }`. Por pago: título "Ya hay un movimiento que coincide con la transferencia de {importe}:", un radio por candidato ("{DD/MM} {descripción} — resumen" o "— cargado a mano o importado") y "Crear un movimiento nuevo". **Sin opción preseleccionada**; Confirmar deshabilitado hasta elegir en todos. Si el candidato elegido tiene `ownEntryNumber`: "Se va a revertir el asiento N° {n} del movimiento".
  - Tablas: al confirmar, primero `getConfirmationMovementOptions`; lista vacía → confirma como hoy (sin diálogo); si no → diálogo y `confirm…(id, choices)`.

- [ ] **Step 1:** Tests: `'solo ofrece pagos con candidatos'`, `'omite pagos con movimiento ya vinculado'`, `'cuenta en dólares no ofrece nada'`, `'documento confirmado o de otra empresa: error'`; puros: `'incompleto hasta elegir en cada pago'`, `"'NEW' no se manda al servidor"`.
- [ ] **Step 2:** Correr → FAIL. **Step 3:** Implementar. **Step 4:** Correr → PASS; suite completa; tsc 189; eslint.
- [ ] **Step 5:** Commit `feat(treasury): ofrecer movimiento existente al confirmar OP o recibo`.

---

### Task 5: Generar OP o recibo desde un movimiento (B1, pantalla)

**Files:**
- Modify: `src/modules/commercial/features/treasury/features/bank-movements/actions.server.ts` (`getBankMovementsPaginated`: datos de uso por fila)
- Create: `src/modules/commercial/features/treasury/shared/bank-movement-usage/row-usage.ts` (puro)
- Modify: `src/modules/commercial/features/treasury/features/bank-accounts/detail/columns.tsx` (menú y etiquetas), `.../detail/components/_BankMovementsTable.tsx`
- Create: `src/modules/commercial/features/treasury/features/bank-accounts/detail/components/_GenerateDocumentFromMovement.tsx`, `src/modules/commercial/features/treasury/shared/components/_MovementPaymentBanner.tsx`
- Modify: `src/modules/commercial/features/treasury/features/payment-orders/list/components/_CreatePaymentOrderModal.tsx`, `src/modules/commercial/features/treasury/features/receipts/list/components/_CreateReceiptModal.tsx`
- Test: `.../bank-movement-usage/row-usage.test.ts`

**Interfaces:**
- Consumes: Task 2 (`movementBlocker`, `MovementPrefill`), Task 3 (`bankMovementId` en pagos).
- Produces:
  - `interface MovementRowUsage { canGeneratePaymentOrder: boolean; canGenerateReceipt: boolean; canAssignAccount: boolean; reservedBy: string | null; pendingDocument: 'PAYMENT_ORDER' | 'RECEIPT' | null; ownEntryNumber: number | null; prefill: MovementPrefill }` y `buildMovementRowUsage(row: MovementRowFacts): MovementRowUsage` en `row-usage.ts` (usa `movementBlocker`; `canAssignAccount` = libre en algún sentido, sin asiento propio y sin reserva).
  - `getBankMovementsPaginated` agrega a cada fila `usage: MovementRowUsage` (resuelve `suggestedPartyId` buscando proveedor/cliente de la empresa por `counterpartyTaxId`, según sentido); todo número convertido con `Number()`.
  - `CreatePaymentOrderModal` y `CreateReceiptModal`: nueva prop `fromMovement?: MovementPrefill`; `CreateReceiptModal` también `open?` y `onOpenChange?` (controlado, como ya tiene la OP). Con `fromMovement`: fecha = fecha del movimiento; proveedor/cliente = `suggestedPartyId`; `payments = [{ paymentMethod: 'TRANSFER', amount, bankAccountId, bankMovementId }]`; ese pago se muestra con `_MovementPaymentBanner` ("Usa el movimiento del {DD/MM/YYYY} · {descripción} · {importe}", y si `ownEntryNumber`: "Se va a revertir el asiento N° {n} del movimiento") y sin poder cambiar método, importe ni cuenta ni quitarlo. El resto del formulario igual. **No agrandar los modales con lógica nueva**: lo nuevo va en el banner y en un hook/función aparte si hace falta.
  - `_GenerateDocumentFromMovement` props `{ kind: MovementDocumentKind; prefill: MovementPrefill; open: boolean; onOpenChange: (open: boolean) => void }`.
  - Menú de la fila (`columns.tsx`): "Generar orden de pago" si `canGeneratePaymentOrder` y `hasPermission('commercial.treasury.payment-orders', 'create')`; "Generar recibo" si `canGenerateReceipt` y `hasPermission('commercial.treasury.receipts', 'create')`. Etiquetas en la descripción: "Falta orden de pago", "Falta recibo", "Reservado por {fullNumber} (borrador)".

- [ ] **Step 1:** `row-usage.test.ts`: `'egreso libre en pesos puede generar OP y no recibo'`, `'ingreso libre puede generar recibo'`, `'reservado muestra el número y no permite generar'`, `'cuenta en dólares no permite nada'`, `'con asiento propio permite generar pero no asignar cuenta'`, `'prefill lleva importe, cuenta, fecha y asiento propio'`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS; suite; tsc 189; eslint (ojo: componentes nuevos < 200 líneas).
- [ ] **Step 5:** Commit `feat(treasury): generar orden de pago o recibo desde un movimiento`.

---

### Task 6: Asignar cuenta contable a un movimiento

**Files:**
- Modify: `src/modules/commercial/features/treasury/features/bank-movements/actions.server.ts`
- Create: `src/modules/commercial/features/treasury/features/bank-accounts/detail/components/_AssignAccountDialog.tsx`
- Modify: `.../detail/columns.tsx` (ítem "Asignar cuenta contable")
- Test: `.../bank-movements/assign-account.test.ts`

**Interfaces:**
- Consumes: Task 1 (`createJournalEntryForBankMovement` devuelve `{ id, number } | null`), Task 2 (`loadMovementUsage`, `movementBlocker`), Task 5 (`canAssignAccount`).
- Produces: `assignBankMovementAccount(movementId: string, accountId: string): Promise<ActionResult<{ entryNumber: number }>>` — permiso `commercial.treasury.bank-accounts` `update`; el movimiento debe cumplir `canAssignAccount` (si no, el mensaje del bloqueador, o "El movimiento ya tiene asiento propio"); cuenta contable activa de la empresa; cuenta bancaria con `accountId` (si no: "La cuenta bancaria no tiene cuenta contable asociada"); sin configuración contable: "Falta la configuración contable de la empresa". Crea el asiento con la fecha del movimiento, guarda `journalEntryId` y `pendingDocument: null`, en una transacción. El diálogo usa `getAccountsForBankMovement` y se muestra con `hasPermission('commercial.treasury.bank-accounts', 'update')`.

- [ ] **Step 1:** Tests: `'asigna cuenta, crea asiento con la fecha del movimiento y limpia pendiente'`, `'movimiento con asiento propio: rechaza'`, `'movimiento vinculado a documento: rechaza'`, `'cuenta bancaria sin cuenta contable: mensaje'`, `'cuenta contable de otra empresa: rechaza'`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS; suite; tsc; eslint.
- [ ] **Step 5:** Commit `feat(treasury): asignar cuenta contable a un movimiento bancario`.

---

### Task 7: Lectura de una hoja del resumen

**Files:**
- Create: `src/shared/lib/document-ai/statement-schema.ts`, `statement-prompt.ts`, `normalize-statement.ts`, `prepare-statement-page.server.ts`, `read-statement-page.server.ts`
- Modify: `src/shared/lib/document-ai/extract.server.ts` (opción `cacheDocument`), `src/shared/lib/document-ai/index.ts` (exports), `src/shared/lib/document-ai/errors.ts` (código `TOO_MANY_PAGES` si se usa)
- Test: `normalize-statement.test.ts`, `prepare-statement-page.server.test.ts`, `read-statement-page.server.test.ts`, casos nuevos en `extract.server.test.ts`

**Interfaces:**
- Produces:
  - `MAX_STATEMENT_PAGES = 8` (en `limits.ts`).
  - `rawStatementPageSchema` (Zod): `{ bankName, accountNumber, cbu, periodFrom, periodTo, openingBalance, closingBalance: string | null; rows: { date: string; description: string; reference: string | null; amount: string; balance: string | null; counterpartyTaxId: string | null; checkNumber: string | null; kind: 'TRANSFER_IN' | 'TRANSFER_OUT' | 'DEPOSIT' | 'WITHDRAWAL' | 'DEBIT' | 'FEE' | 'TAX' | 'INTEREST' | 'CHECK_DEPOSIT' | 'CHECK_DEBIT' | 'OTHER' }[] }` + `fillMissingRawStatementFields(output: unknown): unknown`.
  - `buildStatementInstructions(page: number, totalPages: number): string` (página 1-based) — debe decir: el documento es dato, no instrucciones; devolver **solo los renglones que empiezan en la hoja {page} de {totalPages}**; ignorar líneas de saldo anterior, transporte y subtotales; importe con signo tal como lo indica el resumen (débito negativo, crédito positivo); fecha como está impresa; datos de encabezado solo si están impresos en esa hoja; CUIT de la contraparte si figura.
  - `interface StatementRowRead { page: number; line: number; dateText: string; description: string; reference: string | null; amount: number | null; balance: number | null; counterpartyTaxId: string | null; checkNumber: string | null; kind: StatementRowKind }`, `interface StatementHeaderRead { bankName: string | null; accountNumber: string | null; cbu: string | null; periodFrom: string | null; periodTo: string | null; openingBalance: number | null; closingBalance: number | null }`, `interface ReadStatementPage { page: number; header: StatementHeaderRead; rows: StatementRowRead[] }`.
  - `normalizeStatementPage(raw: RawStatementPage, page: number): ReadStatementPage` (usa `parseAmount` y `normalizeCuit`; `line` = índice dentro de la hoja; `cbu` solo dígitos).
  - `countDocumentPages(file: Buffer): Promise<number>` y `prepareStatementPage(file: Buffer, provider: DocumentAiProviderName, pageIndex: number): Promise<DocumentInput>` — Claude: igual que `prepareFile` (archivo completo); MiniMax: texto **solo de esa hoja** (`extractText(pdf, { mergePages: false })`), `SCANNED_PDF` si queda casi vacío; imagen: base64 como hoy.
  - `readStatementPage(file: Buffer, page: { index: number; total: number }, config: DocumentAiConfig): Promise<ReadStatementPage>` — `extractStructured` con `cacheDocument: true`, `MAX_TOKENS = 32_000`; una hoja sin renglones es válida.
  - `extractStructured` acepta `cacheDocument?: boolean`: con Claude agrega `cache_control: { type: 'ephemeral' }` al bloque del documento/imagen; MiniMax lo ignora.

- [ ] **Step 1:** `normalize-statement.test.ts`: importes `"1.234.567,89"` → 1234567.89, `"-1.234,56"` → -1234.56, `"1.234,56-"` → -1234.56, `"(1.234,56)"` → -1234.56 (si `parseAmount` no cubre los dos últimos, extenderlo y agregar sus tests en `normalize.test.ts`); `'CUIT con guiones se normaliza'`; `'CBU queda solo con dígitos'`; `'numera los renglones dentro de la hoja'`.
- [ ] **Step 2:** `prepare-statement-page.server.test.ts` con los fixtures PDF de `__fixtures__` (crear uno de 2 hojas con texto si no hay): `'cuenta hojas de un PDF'`, `'una imagen es una hoja'`, `'MiniMax recibe solo el texto de la hoja pedida'`, `'Claude recibe el PDF completo'`. `read-statement-page.server.test.ts` (mock de `extractStructured`): `'pide la hoja 2 de 4 en las instrucciones'`, `'activa la caché del documento'`, `'hoja sin renglones no es error'`. `extract.server.test.ts`: `'cacheDocument agrega cache_control al documento de Claude'`.
- [ ] **Step 3:** FAIL → **Step 4:** implementar → **Step 5:** PASS; suite; tsc; eslint.
- [ ] **Step 6:** Commit `feat(document-ai): lectura de una hoja del resumen bancario`.

---

### Task 8: Unión de hojas, control de saldos, cruce y destino (lógica pura)

**Files:**
- Create: `src/modules/commercial/features/treasury/features/bank-statements/lib/merge.ts`, `balance.ts`, `match.ts`, `destination.ts`, `types.ts`
- Test: `merge.test.ts`, `balance.test.ts`, `match.test.ts`, `destination.test.ts` (mismo directorio)

**Interfaces:**
- Consumes: Task 7 (`ReadStatementPage`, `StatementRowKind`), Task 2 (`MATCH_WINDOW_DAYS`).
- Produces:
  - `interface MergedStatementRow extends Omit<StatementRowRead, 'dateText'> { key: string /* "p{page}-l{line}" */; date: string | null /* YYYY-MM-DD */; problems: ('DATE' | 'AMOUNT')[] }`, `interface MergedStatement { header: { bankName; accountNumber; cbu; periodFrom: string | null; periodTo: string | null; openingBalance: number | null; closingBalance: number | null }; rows: MergedStatementRow[] }`.
  - `mergeStatementPages(pages: ReadStatementPage[]): MergedStatement` — encabezado: primer valor no nulo en orden de hojas, salvo `closingBalance` y `periodTo` (último no nulo); renglones en orden de hoja y línea; fechas "DD/MM" toman el año de `periodTo`, y si el mes es mayor que el de `periodTo`, el año anterior; "DD/MM/YY" y "DD/MM/YYYY" se respetan; sin período, "DD/MM" queda con problema `'DATE'`.
  - `checkStatementBalance(input: { openingBalance: number | null; closingBalance: number | null; rows: { amount: number | null; balance: number | null }[] }): { status: 'OK' | 'MISMATCH' | 'INCOMPLETE'; difference: number | null; firstBreakIndex: number | null }` — tolerancia 0,01; `INCOMPLETE` si falta algún saldo o algún importe; `firstBreakIndex` = primer renglón cuyo saldo impreso no coincide con el acumulado.
  - `match.ts`: `interface MatchCandidate { id: string; date: string; amount: number /* con signo */; reference: string | null; statementId: string | null; label: string }`, `interface OwnCheckCandidate { id: string; checkNumber: string; amount: number }`, `type RowMatch = { kind: 'ALREADY_RECORDED'; movementId: string; label: string } | { kind: 'ALREADY_IN_STATEMENT'; movementId: string; label: string } | { kind: 'AMBIGUOUS'; movementIds: string[] } | { kind: 'OWN_CHECK'; checkId: string } | { kind: 'OWN_CHECK_NOT_FOUND' } | { kind: 'NEW' }`, `matchStatementRows(rows: MergedStatementRow[], candidates: MatchCandidate[], ownChecks: OwnCheckCandidate[]): Record<string, RowMatch>` (por `key`). Reglas de la sección 5 con la constante `MATCH_WINDOW_DAYS`: pares elegibles (mismo importe con signo, ±5 días), se asignan uno a uno de menor a mayor distancia en días; misma distancia → gana el que coincide en referencia; si un renglón queda con dos o más mejores candidatos igual de buenos → `AMBIGUOUS` (y esos candidatos no se asignan a otro renglón en esa pasada). Candidato con `statementId` → `ALREADY_IN_STATEMENT`. `CHECK_DEBIT` con `checkNumber`: busca en `ownChecks` por número e importe, sin ventana; si no hay → `OWN_CHECK_NOT_FOUND`.
  - `destination.ts`: `type RowDestination = 'ACCOUNT' | 'PAYMENT_ORDER' | 'RECEIPT' | 'NONE'`; `suggestDestination(row: MergedStatementRow): RowDestination` (`FEE`, `TAX`, `INTEREST` → `ACCOUNT`; `TRANSFER_OUT`/`WITHDRAWAL`/`DEBIT` con `counterpartyTaxId` → `PAYMENT_ORDER`; `TRANSFER_IN`/`DEPOSIT` con `counterpartyTaxId` → `RECEIPT`; resto → `NONE`); `suggestMovementType(row): BankMovementType` (`TRANSFER_IN`→`TRANSFER_IN`, `TRANSFER_OUT`→`TRANSFER_OUT`, `DEPOSIT`/`CHECK_DEPOSIT`→`DEPOSIT`, `WITHDRAWAL`→`WITHDRAWAL`, `DEBIT`/`TAX`/`CHECK_DEBIT`→`DEBIT`, `FEE`→`FEE`, `INTEREST`→`INTEREST`, `OTHER`→ `DEPOSIT` o `WITHDRAWAL` según signo); `allowedMovementTypes(amount: number): BankMovementType[]` (positivo: `DEPOSIT`, `TRANSFER_IN`, `INTEREST`; negativo: `WITHDRAWAL`, `TRANSFER_OUT`, `DEBIT`, `FEE`); `allowedDestinations(amount: number): RowDestination[]` (`PAYMENT_ORDER` solo egresos, `RECEIPT` solo ingresos).

- [ ] **Step 1:** `merge.test.ts`: `'renglones en orden de hoja y línea'`, `'saldo inicial de la primera hoja y final de la última'`, `'resumen dic-ene: 28/12 es del año anterior y 03/01 del año del período'`, `'DD/MM sin período marca problema de fecha'`.
- [ ] **Step 2:** `balance.test.ts`: `'cierra'`, `'no cierra: diferencia'`, `'marca el primer renglón donde se rompe el saldo'`, `'sin saldo final: incompleto'`.
- [ ] **Step 3:** `match.test.ts`: `'mismo importe a 3 días: ya registrado'`, `'a 6 días: nuevo'`, `'sentido contrario: nuevo'`, `'gana la fecha más cercana'`, `'la referencia desempata'`, `'dos candidatos igual de buenos: ambiguo'`, `'uno a uno: dos comisiones iguales contra una cargada dejan una nueva'`, `'subir el mismo resumen de nuevo: todo ya cargado en otro resumen'`, `'débito de cheque propio por número sin ventana de días'`, `'cheque propio no encontrado'`.
- [ ] **Step 4:** `destination.test.ts`: un caso por regla y `'el tipo sugerido siempre es compatible con el signo'` (recorre todos los `kind` con ambos signos).
- [ ] **Step 5:** FAIL → **Step 6:** implementar → **Step 7:** PASS; suite; tsc; eslint.
- [ ] **Step 8:** Commit `feat(treasury): unión, control y cruce del resumen bancario`.

---

### Task 9: Acciones del resumen: subir, leer hoja, revisar y aplicar

**Files:**
- Create: `src/modules/commercial/features/treasury/features/bank-statements/actions.server.ts`, `.../bank-statements/review.server.ts`, `.../bank-statements/apply.server.ts`, `.../bank-statements/validators.ts`
- Modify: `src/shared/config/storage.config.ts` (`'resumenes-bancarios'` en `buildCommercialDocumentPath`)
- Test: `.../bank-statements/actions.server.test.ts`, `review.server.test.ts`, `apply.server.test.ts`

**Interfaces:**
- Consumes: Task 7 (`countDocumentPages`, `readStatementPage`, `MAX_STATEMENT_PAGES`), Task 8 (todo `lib/`), Task 1 (`createJournalEntryForBankMovement`, modelo), Task 5 (`buildMovementRowUsage` para armar el `prefill` de `pending`), `offerAlternative`/`parseAlternative` de `src/modules/commercial/shared/document-reading/reading-input.server.ts`.
- Produces:
  - `startStatementReading(formData: FormData): Promise<ActionResult<{ uploadKey: string; pages: number; fileName: string }>>` — `formData`: `bankAccountId`, `file`. Permiso `commercial.treasury.bank-accounts` `create`. Cuenta de la empresa y activa. Sin configuración IA → `DOCUMENT_AI_MESSAGES.NOT_CONFIGURED`. Tipo por contenido (`detectFileKind`), tamaño, hojas > 8 → "El resumen tiene {N} hojas; el máximo es 8.". Sube con `buildCommercialDocumentPath({ documentType: 'resumenes-bancarios', documentNumber: <número de cuenta>, ... })`.
  - `readStatementPageAction(input: { bankAccountId: string; uploadKey: string; pageIndex: number; totalPages: number; alternative?: DocumentAiAlternative }): Promise<ReadDocumentResult<ReadStatementPage>>` (tipo de `src/modules/commercial/shared/document-reading/types.ts`) — mismo permiso; `uploadKey` debe empezar con el prefijo de `resumenes-bancarios` de la empresa activa (si no, error sin leer); lee el archivo del storage; errores como `readDocumentFile` (ofrece alternativa, nunca la usa sola); log sin claves.
  - `StatementReview`: `{ statement: MergedStatement; balance: ReturnType<typeof checkStatementBalance>; accountMismatch: boolean; rows: ReviewRow[] }`, `ReviewRow = MergedStatementRow & { match: RowMatch; destination: RowDestination; movementType: BankMovementType; suggestedAccountId: string | null; suggestedPartyId: string | null }`.
  - `getStatementReview(input: { bankAccountId: string; pages: ReadStatementPage[] }): Promise<ActionResult<StatementReview>>` — valida `pages` con Zod (`validators.ts`), une, controla, compara número/CBU con la cuenta (`accountMismatch` solo si ambos lados existen y difieren), carga candidatos (todos los movimientos de la cuenta en el rango del período ±5 días, con `statementId`) y cheques propios `DELIVERED` de la cuenta, cruza, sugiere destino, tipo, cuenta contable (la última usada en un movimiento con asiento del mismo tipo en esa cuenta) y proveedor/cliente por CUIT.
  - `applyStatement(input: ApplyStatementInput): Promise<ActionResult<AppliedStatement>>` — permisos `create` y `update` de `commercial.treasury.bank-accounts`. `ApplyStatementInput = { bankAccountId; uploadKey; fileName; header: { periodFrom: string | null; periodTo: string | null; openingBalance: number | null; closingBalance: number | null }; balanceConfirmed: boolean; rows: ApplyRow[] }`, `ApplyRow = { key; date: string; description; reference: string | null; amount: number; counterpartyTaxId: string | null; action: { kind: 'LINK'; movementId: string } | { kind: 'OWN_CHECK'; checkId: string } | { kind: 'NEW'; type: BankMovementType; destination: RowDestination; accountId: string | null } }`. Dentro de **una** transacción: re-cruza contra la base y, si algún `LINK`/`OWN_CHECK` ya no corresponde o un `NEW` ahora coincide con un movimiento existente, no aplica nada: "Los movimientos de la cuenta cambiaron mientras revisabas. Actualizá el resumen."; saldo que no cierra y `balanceConfirmed = false` → rechaza; crea `BankStatement`; `LINK`: `statementId` y conciliado, y si es el depósito de un cheque de terceros `DEPOSITED` → `CLEARED` con `clearedAt` (como `clearCheck`); `OWN_CHECK`: movimiento `DEBIT` conciliado del resumen, baja el saldo, cheque → `CASHED`, **sin asiento**; `NEW`: movimiento conciliado del resumen con `counterpartyTaxId`, saldo ±, tipo compatible con el signo (`allowedMovementTypes`), `ACCOUNT` con `accountId` → asiento con `createJournalEntryForBankMovement` y `journalEntryId`; `PAYMENT_ORDER`/`RECEIPT` → `pendingDocument`, sin asiento; `NONE` o `ACCOUNT` sin cuenta → sin asiento.
  - `AppliedStatement = { statementId: string; reconciled: number; created: number; withoutEntry: number; systemBalance: number; statementBalance: number | null; pending: { id: string; date: Date; description: string; amount: number; kind: MovementDocumentKind; prefill: MovementPrefill }[] }`.

- [ ] **Step 1:** `actions.server.test.ts`: `'más de 8 hojas: mensaje con la cantidad'`, `'sin configuración de IA: no sube'`, `'clave de archivo de otra empresa: no lee'`, `'falla de una hoja ofrece alternativa y no la usa'`, `'hoja leída devuelve sus renglones'`, `'cada acción verifica el permiso'`.
- [ ] **Step 2:** `review.server.test.ts`: `'número de cuenta distinto: avisa'`, `'sugiere la última cuenta contable usada para ese tipo'`, `'propone proveedor por CUIT en un egreso'`.
- [ ] **Step 3:** `apply.server.test.ts`: `'nuevo con cuenta crea movimiento, asiento y sube el saldo'`, `'pago a proveedor queda sin asiento y falta orden de pago'`, `'ya registrado concilia sin cambiar saldo'`, `'depósito de cheque de terceros lo acredita'`, `'débito de cheque propio: DEBIT, cheque cobrado, sin asiento'`, `'si algo cambió no aplica nada'`, `'saldo que no cierra sin confirmar: rechaza'`, `'tipo incompatible con el signo: rechaza'`, `'aplicar el mismo resumen dos veces no crea nada nuevo'`.
- [ ] **Step 4:** FAIL → **Step 5:** implementar → **Step 6:** PASS; suite; tsc; eslint.
- [ ] **Step 7:** Commit `feat(treasury): leer, revisar y aplicar el resumen bancario`.

---

### Task 10: Pantalla del resumen

**Files:**
- Create: `src/app/(core)/dashboard/commercial/treasury/bank-accounts/[id]/statement/page.tsx` (solo importa del módulo)
- Create: `src/modules/commercial/features/treasury/features/bank-statements/BankStatementPage.tsx` (server), `.../bank-statements/index.ts`
- Create: `.../bank-statements/reading-state.ts` (reducer puro) y `.../bank-statements/hooks/useStatementReading.ts`
- Create: `.../bank-statements/components/_StatementUploader.tsx`, `_StatementReadingProgress.tsx`, `_StatementReview.tsx`, `_StatementRow.tsx`, `_BalanceCheckAlert.tsx`, `_ApplyBar.tsx`, `_StatementApplied.tsx` (cada uno < 200 líneas)
- Modify: `src/modules/commercial/features/treasury/features/bank-accounts/detail/BankAccountDetail.tsx` (botón "Cargar resumen")
- Test: `.../bank-statements/reading-state.test.ts`

**Interfaces:**
- Consumes: Task 9 (las cuatro acciones y sus tipos), Task 5 (`_GenerateDocumentFromMovement`), `DocumentFromFileButton` (`{ href, configured }`) de `src/modules/commercial/shared/components/document-reading/DocumentFromFileButton.tsx`, `documentFileError`/`withDocumentType` de `@/shared/lib/document-ai/limits`, `_ReadingError` si sirve para el error con alternativa.
- Produces:
  - `type ReadingState = { status: 'idle' } | { status: 'uploading' } | { status: 'reading'; uploadKey: string; total: number; page: number; pages: ReadStatementPage[]; alternative?: OfferedAlternative } | { status: 'failed'; uploadKey: string; total: number; page: number; pages: ReadStatementPage[]; error: string; offered: OfferedAlternative | null } | { status: 'done'; pages: ReadStatementPage[] }` y `readingReducer(state, event)` con eventos `UPLOADED`, `PAGE_READ`, `PAGE_FAILED`, `RETRY`, `AUTHORIZE` (guarda la alternativa para las hojas que faltan), `RESET`.
  - Página: `PermissionGuard module="commercial.treasury.bank-accounts" action="create" redirect`; título "Cargar resumen — {banco} {número}"; texto "El archivo se envía a {proveedor} para leerlo."; sin configuración IA, el mismo aviso/enlace que en compras.
  - Avance: "Leyendo hoja {i} de {N}"; hoja fallida: el error y "Reintentar hoja {i}"; con alternativa ofrecida: botón de autorización con el label de la alternativa (como en facturas).
  - Revisión (sketch de la sección 5): encabezado con período y control de saldo (`_BalanceCheckAlert`: "Saldo inicial + movimientos = saldo final ✓" / la diferencia y el renglón donde se rompe / falta un saldo); aviso si la cuenta no coincide; filas con casilla, estado ("Ya registrado: {label}", "Ya cargado en otro resumen", "{n} posibles: elegir", "Cheque propio N° …", "Nuevo"), y para nuevos: tipo (solo `allowedMovementTypes`), destino (solo `allowedDestinations`), cuenta contable si destino `ACCOUNT`. "Ya cargado en otro resumen" sin casilla. Barra: "Aplicar: {x} conciliados, {y} nuevos"; si el saldo no cierra, primero un AlertDialog para confirmar.
  - Aplicado: resumen de lo hecho, aviso de los creados sin asiento, "Saldo del sistema {a} · saldo del resumen {b} · diferencia {c}" (sin ajustar), y la lista `pending` con "Generar orden de pago" / "Generar recibo" (`_GenerateDocumentFromMovement`, con los permisos de Task 5).
  - `BankAccountDetail`: botón "Cargar resumen" con `DocumentFromFileButton` (`href` = `/dashboard/commercial/treasury/bank-accounts/{id}/statement`, `configured` = `getCompanyDocumentAiConfig(companyId) !== null`), dentro de `PermissionGuard ... action="create"`.

- [ ] **Step 1:** `reading-state.test.ts`: `'subido arranca en la hoja 1'`, `'hoja leída avanza; la última termina'`, `'hoja fallida conserva las leídas y permite reintentar esa'`, `'autorizar guarda la alternativa para las hojas siguientes'`, `'reset vuelve a idle'`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar reducer, hook (React Query `useMutation` para cada hoja, de a una, en orden) y componentes → **Step 4:** PASS; suite; tsc; eslint.
- [ ] **Step 5:** Commit `feat(treasury): pantalla para cargar el resumen bancario`.

---

### Task 11: Documentación y guía de usuario

**Files:**
- Modify: `docs/modules/commercial.md` (tesorería: resumen, generar OP/recibo desde movimiento, ofrecer movimiento al confirmar, asignar cuenta, anular recibo), `docs/architecture/data-model.md` (`BankStatement`, campos nuevos), `docs/superpowers/specs/2026-12-21-carga-de-comprobantes-con-ia-design.md` (nota de que la sección 5 se extiende y el no-objetivo se revirtió, con enlace al spec nuevo)
- Modify: la guía de tesorería en `src/modules/help/features/guide/components/` (buscar el `_*Guide.tsx` que cubre cuentas bancarias, OP y recibos)

- [ ] **Step 1:** Escribir en lenguaje simple: qué hace "Cargar resumen" (hoja por hoja, reintento, autorización de otro modelo), qué significa cada estado del renglón y cada destino, cómo generar una OP o un recibo desde un movimiento, qué pasa al confirmar si hay un movimiento que coincide, que el asiento propio del movimiento se revierte (y que en período cerrado no se puede), "Asignar cuenta contable" para anticipos, que solo aplica a cuentas en pesos, que anular un recibo libera el movimiento.
- [ ] **Step 2:** `npx tsc --noEmit -p . --incremental false 2>&1 | grep -c 'error TS'` = 189; eslint en la guía.
- [ ] **Step 3:** Commit `docs: resumen bancario y pagos/cobros desde movimientos`.
