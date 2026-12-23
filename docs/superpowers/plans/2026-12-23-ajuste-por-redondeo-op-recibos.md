# Ajuste por redondeo en OP y recibos — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que órdenes de pago y recibos de cobro acepten hasta $1 de diferencia entre lo imputado y pagos + retenciones, guardándola como ajuste por redondeo con su línea en el asiento.

**Architecture:** Un helper puro en tesorería calcula el ajuste en centavos y es la única fuente de la regla (schemas zod, formularios y server actions lo usan). El ajuste se persiste en `PaymentOrder`/`Receipt.roundingAdjustment`. En contabilidad, un helper puro arma la línea del asiento y otro verifica antes de confirmar que exista la cuenta "Diferencias por redondeo" cuando el documento va a generar asiento.

**Tech Stack:** Next.js 16 server actions, Prisma 7 (PostgreSQL), Zod, React Hook Form, vitest, @react-pdf.

**Spec:** `docs/superpowers/specs/2026-12-23-ajuste-por-redondeo-op-recibos-design.md`

**Worktree:** `/home/fabricio/desarrollo_local/contable/.claude/worktrees/rounding-adjustment`, rama `feat/rounding-adjustment` (desde `origin/dev`; el PR va contra `dev`). Antes de la tarea 1: `npm ci`.

## Global Constraints

- Tolerancia: **100 centavos inclusive**, en los dos sentidos (`|ajuste| ≤ 1,00` acepta; `1,01` rechaza).
- Signo: `roundingAdjustment = totalImputado − (pagos + retenciones)`. Negativo = se pagó/cobró de más.
- En recibos, `totalImputado = receiptTotal(items)` (incluye diferencias de cambio a favor que van a ND).
- Sin pagos ni retenciones el documento sigue siendo válido y el ajuste es 0.
- El server **recalcula** el ajuste; nunca toma un valor del cliente.
- Todo en centavos enteros (`Math.round(x * 100)`) para evitar errores de punto flotante.
- Copy exacto:
  - Error de tolerancia: `La diferencia entre facturas y pagos + retenciones supera $1 de redondeo`
  - Falta cuenta: `Configurá la cuenta de Diferencias por redondeo en Contabilidad → Configuración para confirmar documentos con ajuste por redondeo`
  - Etiqueta UI/PDF: `Ajuste por redondeo`
  - Label de configuración: `Cuenta de Diferencias por Redondeo`
- Reglas del repo: logger (no console), sin `:any`, Decimal → `Number()` antes de pasar a client components, client components con prefijo `_`, moment para fechas.
- OP de devolución a socio (`createPartnerRepaymentOrder`) fuera de alcance: su ajuste es siempre 0.

## Review Focus

1. **Factura en USD en un recibo con diferencia de cambio + redondeo**: el ajuste se mide contra `receiptTotal` (con la ND), no contra la suma de `amount`. → test en Tarea 5.
2. **Ajuste exactamente ±1,00 y ±1,01**: borde inclusivo. → tests en Tarea 1.
3. **Montos grandes con centavos** (ej. 1.234.567,89 vs 1.234.568): sin error de float. → test en Tarea 1.
4. **Empresa sin contabilidad (sin `AccountingSettings` o módulo `accounting` inactivo) con ajuste ≠ 0**: confirma igual, sin asiento. → test en Tarea 3.
5. **Editar una OP borrador** que tenía ajuste y ahora cuadra exacto: el ajuste vuelve a 0. → test en Tarea 4.

---

### Task 1: Regla de redondeo y schemas

**Files:**
- Create: `src/modules/commercial/features/treasury/shared/rounding.ts`
- Create: `src/modules/commercial/features/treasury/shared/rounding.test.ts`
- Modify: `src/modules/commercial/features/treasury/shared/validators.ts` (refine de `createReceiptSchema` ~L488 y `createPaymentOrderSchema` ~L603)
- Modify: `src/modules/commercial/features/treasury/shared/validators.test.ts`

**Interfaces:**
- Produces:
  - `export const ROUNDING_TOLERANCE_CENTS = 100`
  - `export const ROUNDING_TOLERANCE_MESSAGE = 'La diferencia entre facturas y pagos + retenciones supera $1 de redondeo'`
  - `export function toCents(value: string | number): number` (`Math.round(Number(value) * 100)`; `''` → 0)
  - `export function computeRoundingAdjustmentCents(args: { itemsCents: number; paymentsCents: number; withholdingsCents: number }): number | null` — devuelve `itemsCents − (paymentsCents + withholdingsCents)`, o `null` si su valor absoluto supera la tolerancia. Si `paymentsCents === 0 && withholdingsCents === 0` devuelve 0.
  - `export function documentAdjustmentCents(args: { itemsTotal: number; payments: { amount: string }[]; withholdings: { amount: string }[] }): number | null` — atajo que suma con `toCents` y llama al anterior; si `payments` y `withholdings` están vacíos devuelve 0.

- [ ] **Step 1: Tests que fallan** en `rounding.test.ts`:
  - `computeRoundingAdjustmentCents({ itemsCents: 8602492, paymentsCents: 8602500, withholdingsCents: 0 })` → `-8`
  - `{ 8602492, 8602400, 0 }` → `92`
  - `{ 10000, 9900, 0 }` → `100`; `{ 10000, 10100, 0 }` → `-100`
  - `{ 10000, 9899, 0 }` → `null`; `{ 10000, 10101, 0 }` → `null`
  - `{ 10000, 0, 0 }` → `0` (sin pagos ni retenciones)
  - `{ 10000, 9000, 1000 }` → `0`
  - `documentAdjustmentCents({ itemsTotal: 1234567.89, payments: [{ amount: '1234568' }], withholdings: [] })` → `-11`
- [ ] **Step 2:** `npx vitest run src/modules/commercial/features/treasury/shared/rounding.test.ts` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `rounding.ts` con las firmas de arriba.
- [ ] **Step 4:** Tests en `validators.test.ts`:
  - `createPaymentOrderSchema`: ítem `'86024.92'` + pago TRANSFER `'86025'` → `success: true`.
  - Ítem `'100'` + pago `'101.01'` → `success: false` con mensaje `ROUNDING_TOLERANCE_MESSAGE` en path `['payments']`.
  - Los mismos dos casos para `createReceiptSchema`.
  - Reusar los builders de datos válidos que ya tenga el archivo (cuentas, fechas, uuids).
- [ ] **Step 5:** Cambiar ambos `.refine` para que acepten `documentAdjustmentCents(...) !== null` (en recibo `itemsTotal: receiptTotal(data.items)`, en OP la suma de `item.amount`) y usen `ROUNDING_TOLERANCE_MESSAGE`.
- [ ] **Step 6:** `npx vitest run src/modules/commercial/features/treasury/shared` → PASS.
- [ ] **Step 7:** Commit `feat(treasury): regla de ajuste por redondeo hasta $1 en OP y recibos`.

### Task 2: Modelo de datos y cuenta contable configurable

**Files:**
- Modify: `prisma/schema.prisma` (`AccountingSettings` ~L498, `Receipt` ~L3253, `PaymentOrder` ~L3350, `Account` para la relación inversa)
- Create: `prisma/migrations/20261223150000_rounding_adjustment/migration.sql`
- Modify: `src/generated/prisma/**` (regenerado, está versionado)
- Modify: `src/modules/accounting/features/settings/integration-schema.ts`, `integration-schema.test.ts`
- Modify: `src/modules/accounting/features/settings/components/_CommercialIntegrationForm.tsx`
- Modify: `src/modules/accounting/features/settings/actions.server.ts` si lista los campos a mano (verificar; si hace spread del schema no se toca).

**Interfaces:**
- Produces:
  - `PaymentOrder.roundingAdjustment Decimal @default(0) @map("rounding_adjustment") @db.Decimal(15, 2)` (ídem `Receipt`).
  - `AccountingSettings.roundingDifferencesAccountId String? @map("rounding_differences_account_id") @db.Uuid` + relación `roundingDifferencesAccount Account? @relation("RoundingDifferencesAccount", ...)`.
  - Campo `roundingDifferencesAccountId: accountField` en `commercialIntegrationSchema`.

- [ ] **Step 1:** Test en `integration-schema.test.ts`: `integrationDefaults({ roundingDifferencesAccountId: 'abc' }).roundingDifferencesAccountId === 'abc'` e `integrationDefaults(null).roundingDifferencesAccountId === null`. Correr → FAIL.
- [ ] **Step 2:** Editar `schema.prisma` y escribir `migration.sql` a mano: dos `ALTER TABLE ... ADD COLUMN "rounding_adjustment" DECIMAL(15,2) NOT NULL DEFAULT 0` (`payment_orders`, `receipts`), `ALTER TABLE "accounting_settings" ADD COLUMN "rounding_differences_account_id" UUID` + FK a `accounts(id)` con `ON DELETE SET NULL ON UPDATE CASCADE`. Copiar el estilo de FK de una migración existente que agregue una cuenta a `accounting_settings`.
- [ ] **Step 3:** `npm run db:generate` y luego `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW"`. Esperado: diff vacío. Si no hay base para shadow, levantar la local (podman, puerto 5535) y aplicar con `npx prisma migrate deploy`.
- [ ] **Step 4:** Agregar `roundingDifferencesAccountId` al schema de integración y un Select "Cuenta de Diferencias por Redondeo" en `_CommercialIntegrationForm.tsx`, junto a "Cuenta de Resultado del Ejercicio", con el mismo patrón (`handleSelectChange`). Texto de ayuda: `Se usa cuando una orden de pago o un recibo cierra con hasta $1 de diferencia`.
- [ ] **Step 5:** `npx vitest run src/modules/accounting/features/settings && npm run check-types` → PASS.
- [ ] **Step 6:** Commit `feat(accounting): cuenta de diferencias por redondeo y campos de ajuste`.

### Task 3: Asientos con línea de redondeo y chequeo de cuenta

**Files:**
- Create: `src/modules/accounting/features/integrations/commercial/rounding.ts`
- Create: `src/modules/accounting/features/integrations/commercial/rounding.test.ts`
- Modify: `src/modules/accounting/features/integrations/commercial/index.ts` (`createJournalEntryForReceipt` ~L554, `createJournalEntryForPaymentOrder` ~L807, export)

**Interfaces:**
- Consumes: `roundingAdjustment` (Task 2), `UserFacingError` de `@/shared/utils/action-result`, `isModuleActiveForCompany` de `@/shared/lib/modules/constants`.
- Produces:
  - `export const ROUNDING_ACCOUNT_MISSING_MESSAGE` (copy de Global Constraints).
  - `export function buildRoundingLine(args: { kind: 'PAYMENT_ORDER' | 'RECEIPT'; adjustment: number; accountId: string; documentNumber: string }): JournalEntryLineInput | null` — `null` si `adjustment === 0`. OP: `adjustment < 0` → debit `|adj|`; `> 0` → credit. Recibo: `< 0` → credit; `> 0` → debit. Descripción `Ajuste por redondeo - {documentNumber}`.
  - `export async function assertRoundingAccountReady(args: { companyId: string; kind: 'PAYMENT_ORDER' | 'RECEIPT'; adjustment: number }, tx: PrismaTransactionClient): Promise<void>` — no hace nada si `adjustment === 0`, si no hay `AccountingSettings`, si `company.activeModules` no incluye accounting (`!isModuleActiveForCompany('accounting', activeModules)`) o si falta `payablesAccountId` (OP) / `receivablesAccountId` (recibo). En cualquier otro caso, si falta `roundingDifferencesAccountId` lanza `UserFacingError(ROUNDING_ACCOUNT_MISSING_MESSAGE)`.

- [ ] **Step 1: Tests que fallan** en `rounding.test.ts`:
  - `buildRoundingLine({ kind: 'PAYMENT_ORDER', adjustment: -0.08, accountId: 'r', documentNumber: 'OP-00001' })` → `{ accountId: 'r', debit: 0.08, credit: 0, description: 'Ajuste por redondeo - OP-00001' }`.
  - OP `+0.92` → credit 0.92. Recibo `-0.08` → credit 0.08. Recibo `+0.92` → debit 0.92. `adjustment: 0` → `null`.
  - `assertRoundingAccountReady` con un `tx` mock (`accountingSettings.findUnique`, `company.findUnique`):
    - ajuste 0 → resuelve;
    - sin settings → resuelve;
    - `activeModules: ['commercial']` → resuelve;
    - settings sin `payablesAccountId` (OP) → resuelve;
    - settings completos sin cuenta de redondeo → rechaza con `ROUNDING_ACCOUNT_MISSING_MESSAGE`;
    - con cuenta → resuelve.
  - Asiento balanceado: test de `createJournalEntryForPaymentOrder` con tx mock: `totalAmount 86024.92`, un pago bancario `86025`, `roundingAdjustment -0.08`. Esperado: `journalEntry.create` con debe = haber = 86.025 y línea de redondeo en el debe. Mismo caso para recibo (`totalAmount 86024.92`, cobro `86025` → redondeo en el haber). Seguir el patrón de mocks de `purchase-invoice-entry.test.ts`.
- [ ] **Step 2:** `npx vitest run src/modules/accounting/features/integrations/commercial/rounding.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `rounding.ts`. En los dos `createJournalEntryFor*`: agregar `roundingAdjustment: true` al select y, después de las retenciones, empujar `buildRoundingLine(...)` si hay ajuste y `settings.roundingDifferencesAccountId`. Si hay ajuste y falta la cuenta, `logger.warn` y seguir: `validateBalance` va a fallar y el confirm ya registra ese caso. El bloqueo real está en `assertRoundingAccountReady`. Exportar ambos helpers desde `index.ts`.
- [ ] **Step 4:** Mismo comando → PASS. `npx vitest run src/modules/accounting` → PASS.
- [ ] **Step 5:** Commit `feat(accounting): línea de ajuste por redondeo en asientos de OP y recibos`.

### Task 4: Órdenes de pago (crear, editar, confirmar, leer)

**Files:**
- Modify: `src/modules/commercial/features/treasury/features/payment-orders/actions.server.ts` (`createPaymentOrder` ~L319, `updatePaymentOrder` ~L1190, `confirmPaymentOrderOrThrow` ~L449, `getPaymentOrder` ~L996)
- Modify: `src/modules/commercial/features/treasury/shared/types.ts` (`PaymentOrderWithDetails` ~L324: `roundingAdjustment: number`)
- Create: `src/modules/commercial/features/treasury/features/payment-orders/rounding-adjustment.test.ts`
- Modify: `confirm-with-movement.test.ts` y `save-with-movement.test.ts` solo si rompen por los mocks nuevos (agregar `assertRoundingAccountReady: vi.fn()` al mock de accounting).

**Interfaces:**
- Consumes: `documentAdjustmentCents`, `ROUNDING_TOLERANCE_MESSAGE` (Task 1); `assertRoundingAccountReady` (Task 3).

- [ ] **Step 1: Tests que fallan** en `rounding-adjustment.test.ts` (mocks como `save-with-movement.test.ts`):
  - `createPaymentOrder` con ítem `86024.92` y pago TRANSFER `86025` → `paymentOrder.create` recibe `totalAmount` 86024.92 y `roundingAdjustment` -0.08 (comparar `Number(...)`).
  - `createPaymentOrder` con ítem `100` y pago `101.01` → rechaza con `ROUNDING_TOLERANCE_MESSAGE` sin llamar a `$transaction`.
  - `updatePaymentOrder` de un borrador con ítem `100` y pago `100` → `roundingAdjustment` 0.
  - `confirmPaymentOrder` de una OP con `roundingAdjustment` -0.08: llama a `assertRoundingAccountReady({ companyId: 'co', kind: 'PAYMENT_ORDER', adjustment: -0.08 }, tx)` antes de `createJournalEntryForPaymentOrder`. Si el assert rechaza, el confirm falla con ese mensaje y no confirma.
  - `confirmPaymentOrder` de OP de socio (`partnerId` no nulo) → no llama al assert.
  - Factura de 86.024,92 con ítem 86.024,92 → `purchaseInvoice.update` con `status: 'PAID'`.
- [ ] **Step 2:** `npx vitest run src/modules/commercial/features/treasury/features/payment-orders` → FAIL.
- [ ] **Step 3:** En create y update, antes de la transacción: `createPaymentOrderSchema.safeParse(data)`, con el mensaje del primer issue como error, igual que `createReceipt`. Calcular `documentAdjustmentCents` y guardar `roundingAdjustment: new Prisma.Decimal((cents / 100).toFixed(2))`. En confirm, dentro de la transacción y antes de procesar pagos, si `!paymentOrder.partnerId`, llamar a `assertRoundingAccountReady` **fuera** del try/catch que traga errores del asiento. En `getPaymentOrder` y su return: `roundingAdjustment: Number(po.roundingAdjustment)`.
- [ ] **Step 4:** Mismo comando → PASS (incluye los tests existentes de la carpeta).
- [ ] **Step 5:** Commit `feat(payment-orders): guardar y validar ajuste por redondeo`.

### Task 5: Recibos de cobro (crear, confirmar, leer)

**Files:**
- Modify: `src/modules/commercial/features/treasury/features/receipts/actions.server.ts` (`createReceipt` ~L163, `confirmReceiptOrThrow` ~L325, `getReceipt` ~L1020)
- Modify: `src/modules/commercial/features/treasury/shared/types.ts` (`ReceiptWithDetails` ~L214)
- Create: `src/modules/commercial/features/treasury/features/receipts/rounding-adjustment.test.ts`
- Modify: mocks de accounting en `confirm-with-movement.test.ts`, `confirm-receipt-arca.test.ts`, `cancel-with-movement.test.ts` y `create-with-movement.test.ts` si rompen.

**Interfaces:**
- Consumes: `toCents`, `computeRoundingAdjustmentCents`, `ROUNDING_TOLERANCE_MESSAGE` (Task 1); `assertRoundingAccountReady` (Task 3).

- [ ] **Step 1: Tests que fallan** (mocks como `create-with-movement.test.ts`):
  - `createReceipt` con factura en ARS de 86.024,92 y cobro TRANSFER `86025` → `receipt.create` con `totalAmount` 86024.92 y `roundingAdjustment` -0.08.
  - `createReceipt` con diferencia de 1,01 → rechaza con `ROUNDING_TOLERANCE_MESSAGE`.
  - **Review Focus 1:** factura USD cuyo `resolveReceiptItem` da `amount` 1000 y `exchangeDifference` +50 (`receiptTotal` = 1050), cobro `1050.40` → `roundingAdjustment` -0.40 y `totalAmount` 1050.
  - `confirmReceipt` con `roundingAdjustment` 0.92 → llama a `assertRoundingAccountReady({ companyId: 'co', kind: 'RECEIPT', adjustment: 0.92 }, tx)`; si rechaza, no confirma.
- [ ] **Step 2:** `npx vitest run src/modules/commercial/features/treasury/features/receipts` → FAIL.
- [ ] **Step 3:** En `createReceipt`, reemplazar el chequeo `covered !== totalAmount` (~L205) por `computeRoundingAdjustmentCents({ itemsCents: toCents(totalAmount), paymentsCents, withholdingsCents })`: `null` → `throw new Error(ROUNDING_TOLERANCE_MESSAGE)`; si no, guardar `roundingAdjustment`. En confirm, llamar al assert dentro de la transacción y antes de los pagos, fuera del try/catch del asiento. `getReceipt` devuelve `Number(...)`.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(receipts): guardar y validar ajuste por redondeo`.

### Task 6: UI — formularios, detalle y PDF

**Files:**
- Create: `src/modules/commercial/features/treasury/shared/components/_DocumentTotalsSummary.tsx`
- Modify: `src/modules/commercial/features/treasury/features/payment-orders/list/components/_CreatePaymentOrderModal.tsx` (~L290-312 cálculo, ~L1086-1130 resumen y botón). Verificar si `_EditPaymentOrderModal.tsx` reusa este formulario; si tiene su propio resumen, aplicar lo mismo.
- Modify: `src/modules/commercial/features/treasury/features/receipts/list/components/_CreateReceiptModal.tsx` (~L169-190, ~L810-867)
- Modify: `_PaymentOrderDetailModal.tsx` (~L83), `_ReceiptDetailModal.tsx` (~L84)
- Modify: `payment-orders/shared/pdf/{types.ts,data-mapper.ts,PaymentOrderTemplate.tsx}`, `receipts/shared/pdf/{types.ts,data-mapper.ts,ReceiptTemplate.tsx}`

**Interfaces:**
- Consumes: `documentAdjustmentCents`, `ROUNDING_TOLERANCE_MESSAGE` (Task 1); `roundingAdjustment: number` en `PaymentOrderWithDetails`/`ReceiptWithDetails` (Tasks 4-5).
- Produces: `_DocumentTotalsSummary({ itemsLabel: string; totalItems: number; totalPayments: number; totalWithholdings: number; hasPayments: boolean; hasWithholdings: boolean; adjustmentCents: number | null })`, más `export function canSubmitTotals(args: { hasPayments: boolean; hasWithholdings: boolean; adjustmentCents: number | null }): boolean` (`true` si no hay pagos ni retenciones o si `adjustmentCents !== null`).

- [ ] **Step 1:** Test unitario de `canSubmitTotals` en `shared/components/document-totals.test.ts`. Por eso `canSubmitTotals` vive en un `document-totals.ts` aparte, no en el `.tsx`. Casos: sin pagos → true; `adjustmentCents: -8` → true; `null` → false. Correr → FAIL, implementar, → PASS.
- [ ] **Step 2:** `_DocumentTotalsSummary` muestra los totales actuales y:
  - Si `adjustmentCents === 0`: "Diferencia $0,00" en verde (como hoy).
  - Si `adjustmentCents` es distinto de 0 y no es null: "Ajuste por redondeo $X" en `text-amber-600`, con signo, y el texto `Se registra como ajuste por redondeo`.
  - Si `null`: "Diferencia $X" en `text-destructive` y `ROUNDING_TOLERANCE_MESSAGE`.
  - Sin pagos ni retenciones: el texto actual "Sin pagos — podrá vincular desde conciliación bancaria".
  - Responsive con `flex-wrap`.
- [ ] **Step 3:** Reemplazar en los dos modales el bloque de resumen por el componente y el `disabled` del submit por `!canSubmitTotals(...)`. Ambos modales deben quedar con menos líneas que antes.
- [ ] **Step 4:** En los modales de detalle, debajo de "Total", si `roundingAdjustment !== 0`: renglón "Ajuste por redondeo" con el monto. En ambos PDF: `roundingAdjustment: number` en types, `Number(...)` en el mapper (agregar el campo al select de la query que lo alimenta) y renglón condicional en el template junto al total.
- [ ] **Step 5:** `npm run check-types && npm run lint && npx vitest run src/modules/commercial/features/treasury` → PASS.
- [ ] **Step 6:** Verificación manual con `npm run dev` (DB local podman 5535, login `admin@contable.local`):
  - OP con transferencia de 86.025 contra una factura de 86.024,92 → muestra "Ajuste por redondeo -$0,08" y deja guardar.
  - Al confirmar sin cuenta configurada → muestra el mensaje de cuenta faltante.
  - Con la cuenta configurada → confirma, la factura queda Pagada y el asiento queda balanceado.
  - Captura del detalle y del PDF.
- [ ] **Step 7:** Commit `feat(treasury): mostrar ajuste por redondeo en formularios, detalle y PDF`.

### Task 7: Documentación

**Files:**
- Modify: `docs/modules/commercial.md` (sección tesorería: OP y recibos) y `docs/modules/accounting.md` (cuenta de integración nueva)
- Modify: `docs/architecture/data-model.md` (3 campos nuevos)
- Modify: `src/modules/help/features/guide/components/_TreasuryGuide.tsx` (OP y recibos: qué es el ajuste, tope $1, qué pasa si supera) y `_AccountingGuide.tsx` (configurar "Cuenta de Diferencias por Redondeo")

- [ ] **Step 1:** Escribir las secciones con el ejemplo 86.024,92 / 86.025 → ajuste -0,08.
- [ ] **Step 2:** `npm run check-types && npm run lint && npm test` → todo PASS.
- [ ] **Step 3:** Commit `docs: ajuste por redondeo en OP y recibos`.
