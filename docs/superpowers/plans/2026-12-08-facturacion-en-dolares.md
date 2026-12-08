# Facturación en dólares y diferencia de cambio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Facturas en pesos con referencia USD (TC de emisión) y recibos que, cobrando al TC del día, generan automáticamente la ND/NC por diferencia de cambio.

**Architecture:** Columnas nuevas en `SalesInvoice` y `ReceiptItem`. Toda la aritmética vive en un módulo puro (`commercial/shared/exchange-difference.ts`) y en las funciones de cálculo de factura extraídas a `invoices/shared/invoice-calculations.ts`, ambos con tests. `confirmReceipt` llama a un helper de servidor que crea la ND/NC confirmada dentro de la misma transacción.

**Tech Stack:** Next.js 16 server actions, Prisma 7, React Hook Form + Zod, vitest, moment.

**Spec:** `docs/superpowers/specs/2026-12-08-facturacion-en-dolares-design.md`

## Global Constraints

- A ARCA se informa siempre `PES`, cotización 1. No tocar `monId`/`monCotiz`.
- Montos en pesos redondeados a 2 decimales (`Math.round(x * 100) / 100`); TC con hasta 6 decimales.
- Letra B: precios de línea con IVA incluido (`voucherType.includes('_B')`), igual que hoy.
- La ND/NC generada: fecha = día de confirmación del recibo; `currency ARS`; `originalInvoiceId` = factura; `generatedByReceiptId` = recibo; estado `CONFIRMED` antes de imputar; sin CAE.
- Producto de la línea: servicio `DIF-CAMBIO` "Diferencia de cambio", creado por empresa si no existe.
- Reglas del repo: logger, moment, `_` en client components, AlertDialog, sin `:any` nuevos, Decimal→Number al cliente, `checkPermission` en cada action, componentes nuevos < 200 líneas.

## Review Focus

- Pago total de una factura en USD con TC de cobro = TC de emisión: diferencia 0, no se genera nada, la factura queda Cobrada sin centavos. → test en Task 2.
- Pago parcial y luego el resto: la segunda vez el pendiente USD sale de `pendienteARS / TC emisión` y el total pagado cierra exacto. → test en Task 2.
- Factura con líneas al 21% y al 10,5%: la ND reparte la diferencia por alícuota y la suma de líneas = diferencia exacta. → test en Task 2.
- Recibo con una factura en pesos y otra en USD: la de pesos no cambia de comportamiento. → test de validación en Task 6.
- Anular un recibo cuya ND ya tiene CAE: se bloquea con mensaje claro; sin CAE, se anulan ambas y la factura vuelve a Pendiente. → Task 8.

---

### Task 1: Migración

**Files:** Modify `prisma/schema.prisma`; Create `prisma/migrations/20261208150000_usd_invoicing/migration.sql`

**Interfaces — Produces:**
- `SalesInvoice.currency Currency @default(ARS)`, `exchangeRate Decimal? @db.Decimal(18,6)`, `foreignTotal Decimal? @map("foreign_total") @db.Decimal(15,2)`, `generatedByReceiptId String? @db.Uuid` (`@map("generated_by_receipt_id")`, relación `generatedByReceipt Receipt? @relation("ReceiptGeneratedDocuments", onDelete: SetNull)`), `@@index([generatedByReceiptId])`.
- `Receipt.generatedDocuments SalesInvoice[] @relation("ReceiptGeneratedDocuments")`.
- `ReceiptItem.exchangeRate Decimal? @db.Decimal(18,6)`, `foreignAmount Decimal? @map("foreign_amount") @db.Decimal(15,2)`, `exchangeDifference Decimal? @map("exchange_difference") @db.Decimal(15,2)`.

- [ ] Editar el schema sin `prisma format` (no reformatear el archivo).
- [ ] `DATABASE_URL=postgresql://u:p@localhost:5432/dummy npx prisma migrate diff --from-schema <schema de HEAD> --to-schema prisma/schema.prisma --script` → solo `ALTER TABLE ... ADD COLUMN`, índice y FK.
- [ ] `npm run db:generate` (con la misma URL ficticia) y `npx prisma validate` → válido.
- [ ] Commit `feat(db): moneda de referencia en facturas y diferencia de cambio en recibos`.

### Task 2: Lógica pura de diferencia de cambio

**Files:** Create `src/modules/commercial/shared/exchange-difference.ts`, Test `src/modules/commercial/shared/exchange-difference.test.ts`

**Interfaces — Produces:**
- `roundMoney(x: number): number`
- `toArs(foreign: number, rate: number): number` — `roundMoney(foreign * rate)`.
- `netToVatIncluded(net: number, vatRate: number): number` — `roundMoney(net * (1 + vatRate/100))`.
- `pendingForeign(p: { total: number; pendingArs: number; foreignTotal: number; exchangeRate: number }): number` — `foreignTotal` si `pendingArs === total`; si no `roundMoney(pendingArs / exchangeRate)`.
- `computeReceiptItemExchange(p: { foreignAmount: number; pendingForeign: number; pendingArs: number; issueRate: number; paymentRate: number }): { amount: number; collected: number; difference: number }` — reglas del spec (valorEmision exacto si se cancela todo el pendiente; `amount` = valorEmision si diferencia ≥ 0, `collected` si < 0).
- `differenceVoucherType(invoiceType: VoucherType, difference: number): VoucherType | null` — `FACTURA_X`/`NOTA_DEBITO_X` → `NOTA_DEBITO_X` si >0, `NOTA_CREDITO_X` si <0, `null` si 0.
- `splitDifferenceByVat(p: { difference: number; lines: Array<{ subtotal: number; vatRate: number }>; letter: 'A' | 'B' | 'C' }): Array<{ vatRate: number; unitPrice: number }>` — `difference` en valor absoluto, con IVA. Agrupa neto por alícuota, reparte proporcional; para A devuelve neto (unitPrice = parte/(1+alícuota)), para B el bruto; para C una sola línea `vatRate 0` por el total. La última línea absorbe el redondeo para que el total recalculado (con `calculateLineAmounts` de Task 3) sume exactamente `difference`.

- [ ] **Tests** (valores del ejemplo del spec):
  - `computeReceiptItemExchange({ foreignAmount: 272.25, pendingForeign: 272.25, pendingArs: 272250, issueRate: 1000, paymentRate: 1050 })` → `{ amount: 272250, collected: 285862.5, difference: 13612.5 }`.
  - Igual con `paymentRate: 950` → `{ amount: 258637.5, collected: 258637.5, difference: -13612.5 }`.
  - `paymentRate: 1000` → `difference: 0`, `amount: 272250`.
  - Pago parcial: `foreignAmount: 100` sobre `pendingForeign: 272.25`, issue 1000, pay 1050 → `amount: 100000, difference: 5000`; luego `pendingForeign({ total: 272250, pendingArs: 172250, foreignTotal: 272.25, exchangeRate: 1000 })` → `172.25`.
  - Pendiente con TC no entero: `pendingForeign({ total: 100000, pendingArs: 33333.33, foreignTotal: 90.09, exchangeRate: 1109.99 })` → `30.03`; `computeReceiptItemExchange` cancelando esos 30.03 devuelve `amount: 33333.33` (exacto, sin centavos colgados).
  - `differenceVoucherType('FACTURA_A', 1)` → `'NOTA_DEBITO_A'`; `('FACTURA_B', -1)` → `'NOTA_CREDITO_B'`; `('FACTURA_C', 0)` → `null`.
  - `splitDifferenceByVat({ difference: 13612.5, lines: [{ subtotal: 225000, vatRate: 21 }], letter: 'A' })` → `[{ vatRate: 21, unitPrice: 11250 }]`; con `letter: 'B'` → `[{ vatRate: 21, unitPrice: 13612.5 }]`; `letter: 'C'` → `[{ vatRate: 0, unitPrice: 13612.5 }]`.
  - Mixto 21% y 10,5% (neto 1000 y 1000, diferencia 100): dos líneas cuyo total con IVA suma 100.00 exacto.
  - `netToVatIncluded(225, 21)` → `272.25`.
- [ ] `npx vitest run src/modules/commercial/shared/exchange-difference.test.ts` → FAIL (módulo inexistente); implementar; → PASS.
- [ ] Commit `feat(commercial): cálculo de diferencia de cambio`.

### Task 3: Extraer el cálculo de factura y guardar la moneda

**Files:**
- Create `src/modules/commercial/features/sales/features/invoices/shared/invoice-calculations.ts` (+ `.test.ts`)
- Modify `.../invoices/list/actions.server.ts` (`createInvoice`, `updateInvoice` usan el módulo; borrar las copias locales)
- Modify `.../invoices/shared/validators.ts` (`invoiceFormSchema` y `createInvoiceSchema`: `currency: z.enum(['ARS','USD']).default('ARS')`, `exchangeRate: z.string().optional()`; refine: si `USD`, `exchangeRate` > 0)

**Interfaces — Produces:**
- `calculateLineAmounts(...)`, `calculateGlobalDiscount(...)`, `calculateInvoiceTotalsWithGlobalDiscount(...)` — mismas firmas y comportamiento que las actuales en `actions.server.ts:433-547`.
- `calculateInvoiceTotals(input: { lines: Array<{ quantity: number; unitPrice: number; vatRate: number; discountPercent: number | null; discountAmount: number | null }>; globalDiscountPercent: number | null; globalDiscountAmount: number | null; vatIncluded: boolean }): { lines: Array<{ subtotal; vatAmount; total; discountValue }>; subtotal: number; vatAmount: number; total: number; totalBeforeDiscount: number; discountTotal: number }` — lo que hoy hace `createInvoice` entre las líneas 679-730.
- En `createInvoice`/`updateInvoice`: si `currency === 'USD'`, `unitPrice` y `discountAmount` de las líneas y `globalDiscountAmount` vienen en USD → se convierten con `toArs` antes de calcular; se guardan `currency`, `exchangeRate`, `foreignTotal = roundMoney(total / exchangeRate)`. Si `ARS`: `exchangeRate`/`foreignTotal` null.

- [ ] Tests que fijan el comportamiento actual: A (neto 1000 al 21% → total 1210), B (precio 1210 → neto 1000, IVA 210), descuento global % en A y en B, y un caso USD convertido (precio 225 USD, TC 1000, A → total 272250).
- [ ] RED → extraer → GREEN; `npm test` completo verde.
- [ ] check-types sin errores nuevos en los archivos tocados. Commit `refactor(invoices): cálculo de factura en módulo propio y moneda de referencia`.

### Task 4: Formulario, presupuesto → factura, detalle y PDF

**Files:**
- Create `src/modules/commercial/shared/exchange-rate-actions.server.ts` — `getUsdSellRate(date: string /* YYYY-MM-DD */): Promise<number | null>` (permiso: `commercial.invoices` view o `commercial.treasury.receipts` view, sin redirect; lee `ExchangeRate` `currency 'USD'`, `date`, devuelve `Number(sellRate)`).
- Create `.../invoices/create/components/_InvoiceCurrencyFields.tsx` — selector Pesos/Dólares, input TC (precarga con `getUsdSellRate(issueDate)` vía `useQuery` cuando está vacío), muestra "Total USD x = $ y".
- Modify `_InvoiceForm.tsx` — usa `_InvoiceCurrencyFields`; etiquetas de precio "Precio (USD)" cuando corresponde; totales mostrados en USD y equivalente ARS; envía `currency`/`exchangeRate`.
- Modify `src/modules/commercial/features/quotes/list/actions.server.ts` `convertQuoteToInvoiceData` — devuelve `currency` del presupuesto; y el `_InvoiceForm` al cargar la conversión: setea moneda y, si el tipo es B, pasa precios con `netToVatIncluded` (también en ARS).
- Modify detalle de factura (`invoices/detail/InvoiceDetail.tsx`) y su PDF (`invoices` pdf data-mapper/template) — leyenda "Equivalente a USD {foreignTotal} — TC {exchangeRate}" si `currency !== 'ARS'`.

- [ ] Test de la regla de conversión de presupuesto (función pura `quoteLineToInvoicePrice(netPrice, vatRate, voucherType)` en `exchange-difference.ts` o junto a validators): B → con IVA, A/C → neto.
- [ ] RED → GREEN; check-types/eslint sin errores nuevos; commit `feat(invoices): facturas con referencia en dólares`.

### Task 5: ARCA — CAE de comprobantes cobrados y ND asociada

**Files:** Modify `src/modules/commercial/features/arca/actions.server.ts`; Create `src/modules/commercial/features/arca/services/associated-vouchers.ts` (+ test)

**Interfaces — Produces:** `buildAssociatedVouchers(invoice: { voucherType: VoucherType; originalInvoice: { voucherType; number; pointOfSale: { number } ; issueDate } | null }): CbteAsoc[] | undefined` — devuelve el asociado para NC **y ND**; `undefined` para facturas.

- [ ] Tests: NC con original → 1 asociado; ND con original → 1 asociado; factura → `undefined`; ND sin original → `undefined`.
- [ ] `requestCAE`: estados permitidos `['CONFIRMED','PARTIAL_PAID','PAID']`; usa `buildAssociatedVouchers`; los tres `checkPermission('commercial.sales-invoices', …)` → `'commercial.invoices'`.
- [ ] Commit `fix(arca): CAE de comprobantes cobrados y ND con comprobante asociado`.

### Task 6: Recibo — cobrar facturas en USD

**Files:**
- Modify `receipts/actions.server.ts` `getPendingInvoices` — agrega `currency`, `exchangeRate`, `foreignTotal`, `pendingForeign` al `PendingInvoice` (tipo en `treasury/shared/types.ts`), `hasCae: boolean`, `requiresCae: boolean` (punto de venta con ARCA).
- Modify `treasury/shared/validators.ts` — `receiptItemSchema` + `paymentRate?: string`, `foreignAmount?: string`; el refine del total usa `receiptItemCollected(item)`.
- Create `receipts/shared/receipt-totals.ts` (+ test): `receiptItemCollected(item: { amount: string; exchangeDifference?: number })`, `receiptTotal(items)` = `Σ amount + Σ max(diferencia, 0)`.
- Modify `createReceipt` — valida en servidor con `createReceiptSchema` (parse) y, para cada ítem USD, recalcula con `computeReceiptItemExchange` desde la DB (no confía en el cliente); guarda `amount`, `exchangeRate` (de cobro), `foreignAmount`, `exchangeDifference`; `totalAmount = receiptTotal`.
- Create `receipts/list/components/_ForeignItemFields.tsx` — para la fila de una factura USD: TC emisión (solo lectura), pendiente USD, inputs TC de cobro (precarga `getUsdSellRate(fecha del recibo)`) y USD a cancelar (default pendiente), pesos a cobrar y aviso "Se generará una Nota de Débito/Crédito por $X"; setea `items.N.amount` con el `amount` calculado.
- Modify `_CreateReceiptModal.tsx` — renderiza `_ForeignItemFields` para facturas con `currency !== 'ARS'`; totales con `receiptTotal`.

- [ ] Tests de `receipt-totals`: factura en pesos (diferencia 0) + factura USD con diferencia +13612.5 → total = suma + 13612.5; con −13612.5 → no suma la negativa.
- [ ] RED → GREEN; check-types/eslint; commit `feat(receipts): cobro de facturas en dólares con tipo de cambio del día`.

### Task 7: Generar la ND/NC al confirmar el recibo

**Files:**
- Create `src/modules/commercial/features/sales/features/invoices/shared/exchange-difference-document.server.ts` — `createExchangeDifferenceDocument(tx: TransactionClient, p: { companyId: string; userId: string; receipt: { id: string; fullNumber: string }; invoice: { id; voucherType; pointOfSaleId; customerId; fullNumber; exchangeRate: number; lines: Array<{ subtotal: number; vatRate: number }> }; item: { foreignAmount: number; paymentRate: number; difference: number } }): Promise<{ id: string; total: number; voucherType: VoucherType } | null>`
  - `differenceVoucherType`; número = último del punto de venta/tipo + 1 (misma consulta que `getNextInvoiceNumber`, dentro de `tx`); producto `DIF-CAMBIO` (upsert por `companyId`+`code`); líneas con `splitDifferenceByVat` y totales con `calculateInvoiceTotals`; `status: 'CONFIRMED'`, `issueDate` hoy; asiento con `createJournalEntryForSalesInvoice(id, companyId, tx)` y guardar `journalEntryId`.
- Modify `confirmReceipt`:
  - Antes de la transacción: si algún ítem tiene `exchangeDifference ≠ 0` y su factura `requiresCae && !cae` → error "Pedí primero el CAE de la factura {fullNumber}…".
  - En la transacción, por ítem con diferencia: crear documento; **ND** → `tx.receiptItem.create({ receiptId, invoiceId: nd.id, amount: nd.total })` y la ND pasa a `PAID`; **NC** → `tx.salesCreditNoteApplication.create({ creditNoteId: nc.id, invoiceId, amount: nc.total, … })` y NC `PAID`. Luego el recálculo de estado de facturas existente (incluye la NC aplicada).
  - Verificar que `createJournalEntryForReceipt` use `receipt.totalAmount` (ya incluye la diferencia positiva).
- Modify `getReceipt` / `_ReceiptDetailModal.tsx` — lista "Comprobantes generados" (tipo, número, total, link). Modify detalle de factura — "Generada por el recibo {fullNumber}".

- [ ] Test de integración de la regla de selección (pura): `planExchangeDocuments(items)` → lista de `{ invoiceId, kind: 'ND'|'NC', amount }` ignorando diferencias 0 (en `exchange-difference.ts`).
- [ ] RED → GREEN; check-types/eslint; commit `feat(receipts): ND/NC automática por diferencia de cambio`.

### Task 8: Anulación del recibo

**Files:** Modify `receipts/actions.server.ts` `cancelReceipt`; `receipts/shared/cancellation.ts` (+ test)

**Interfaces — Produces:** `getGeneratedDocumentsBlocker(docs: Array<{ fullNumber: string; cae: string | null }>): string | null` — mensaje si alguno tiene CAE.

- [ ] Test: sin docs → null; doc sin CAE → null; con CAE → "No se puede anular: la Nota de Débito 0001-00000012 ya tiene CAE. Compensala primero con una Nota de Crédito."
- [ ] `cancelReceipt`: bloquear con el helper; si no, por cada doc generado: borrar su `SalesCreditNoteApplication` (si NC), `reverseJournalEntryForDocument`, estado `CANCELLED`; los `ReceiptItem` de la ND se van con el recibo anulado (ya no cuentan); recalcular estado de facturas (lógica existente).
- [ ] RED → GREEN; commit `feat(receipts): anular recibos con diferencia de cambio`.

### Task 9: Documentación

- [ ] Guía (`_CommercialGuide.tsx` facturas; `_TreasuryGuide.tsx` recibos): facturar en dólares, cobrar a otro TC, ND/NC automática, CAE de la ND/NC, anulación.
- [ ] `docs/modules/commercial.md` (flujo de ventas, recibos, tabla de efectos), `docs/architecture/data-model.md`.
- [ ] Commit `docs: facturación en dólares y diferencia de cambio`.
