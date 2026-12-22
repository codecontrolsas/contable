# Carga de facturas de venta desde archivo — Plan de implementación (parte 2 de 3)

> **Reemplazado el 2026-12-22:** la configuración de IA ya no usa variables de entorno (`ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`, `DOCUMENT_AI_PROVIDER`, `DOCUMENT_AI_MODEL`, `getDocumentAiConfig()`): es por empresa, en Empresa → Lectura con IA. Ver `docs/superpowers/specs/2026-12-22-configuracion-ia-por-empresa-design.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Subir el PDF o la foto de una factura de venta ya emitida (con número, fecha, CAE y vencimiento del CAE), que un modelo la lea y que el formulario de venta quede completo para revisar y guardar en borrador.

**Architecture:** Se reutiliza el lector de la parte 1 (`src/shared/lib/document-ai/`), con un prompt neutro que también lee la condición fiscal del receptor. Las piezas de la parte 1 que no dependen de compras pasan a `src/modules/commercial/shared/document-reading/` y las usan las dos cargas. Una función pura traduce la lectura al formulario de venta, que suma un modo "ya emitida" (número, CAE y vencimiento fijos). Una acción nueva, `createIssuedInvoice`, guarda el borrador con ese número y CAE y devuelve `ActionResult`.

**Tech Stack:** Next.js 16.1.3, React 19, Prisma 7, Zod 4, vitest. Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-21-carga-de-comprobantes-con-ia-design.md` (secciones 1, 2, 4, 6 y 7). El banco tiene su propio plan después.

## Global Constraints

- Rama `feat/ai-sales-invoices` creada desde `feat/ai-purchase-invoices` (PR #39), en el worktree `.claude/worktrees/ai-sales-invoices`. El PR va contra `dev` recién cuando #39 esté en `dev` (si se abre antes, retargetear a `dev` antes de mergear).
- El directorio principal (`/home/fabricio/desarrollo_local/contable`) tiene cambios sin commitear del usuario: no se toca.
- Sin `any`, sin `console.*` (usar `logger`), fechas con `moment`, sin `confirm()`/`alert()`.
- Client Components con prefijo `_`; componentes nuevos de menos de 200 líneas.
- Toda server action nueva: `checkPermission(...)` primero y empresa desde `getActiveCompanyId()`, nunca del cliente.
- Las actions nuevas devuelven `ActionResult<T>` (`src/shared/utils/action-result.ts`) con `UserFacingError` para los mensajes al usuario.
- Los logs guardan ids, proveedor, modelo, tokens, duración y resultado. **Nunca** contenido del archivo, claves, importes ni datos del cliente.
- Un dato que no se lee queda vacío y marcado; nunca se estima (tampoco el tipo de cambio: en una factura leída no se precarga la cotización del día).
- **Nunca se lee con otro modelo o proveedor que el configurado sin autorización expresa del usuario en pantalla, cada vez.**
- Archivos: PDF, JPG, PNG, WEBP; hasta 10 MB. Adjunto en la carpeta `facturas-venta` de `buildCommercialDocumentPath`. **No usar `uploadDocumentAttachment`.**
- Permisos: leer, guardar y adjuntar = `commercial.invoices` `create`; crear cliente = `commercial.clients` `create`. El punto de venta no se crea desde la carga: se enlaza a `/dashboard/commercial/points-of-sale`.
- Textos en español rioplatense, como el resto de la app.
- No cambia: `confirmInvoice` (stock y asiento como hoy, sin pedir CAE) ni la carga manual de facturas sin archivo, salvo lo que diga cada tarea.

## Decisiones (tomadas al planificar)

1. **Factura ya emitida = tiene número del archivo.** Número, punto de venta, tipo y CAE se cargan del archivo y se pueden corregir antes de guardar. Mientras la factura emitida siga en borrador, al editarla también se pueden corregir número, punto de venta, tipo, CAE y vencimiento (`updateIssuedInvoice`, con los mismos controles que al crear; el duplicado excluye a la propia factura). Al confirmarla quedan fijos. (cambiada el 2026-12-22 a pedido del usuario)
2. **La letra no se valida contra la condición fiscal actual del cliente** al guardar una factura emitida: AFIP ya la aceptó al emitirla. En la carga manual se sigue validando.
3. **Si el punto de venta tiene `afipEnabled`, CAE y vencimiento del CAE son obligatorios.** Sin AFIP, son opcionales; si hay CAE, debe tener 14 dígitos y va con su vencimiento.
4. **Total impreso:** en pesos, una diferencia de hasta $1 se absorbe en el neto de la línea de mayor importe para guardar el total impreso. Más de $1 exige confirmar (como compras). En dólares no se ajusta: solo se compara.
5. **Editar un borrador emitido** recalcula con la misma regla, usando como "impreso" el total guardado (`printedTotal: Number(invoice.total)`; ARS ≤ $1 se absorbe). El tipo de comprobante ahora se puede corregir en borrador. (cambiada el 2026-12-22 a pedido del usuario)
6. **Factura B:** el precio impreso ya incluye IVA, como el formulario. La alícuota sale del producto elegido o, si no hay, 21, y la línea queda marcada.
7. **Percepciones, importes no gravados o exentos, recibos y monedas que no sean ARS o USD** bloquean el guardado desde archivo, con el motivo a la vista (spec 4).
8. **Cliente:** se busca por CUIT comparando solo dígitos. Si no existe, "Crear cliente" con nombre, CUIT y condición fiscal leídos y editables. Consumidor final sin CUIT: se elige o se crea un cliente a mano; no se inventa un cliente genérico.
9. **Emisor distinto de la empresa:** aviso, no bloquea (el emisor no se guarda; puede estar mal leído). **Receptor = la empresa:** aviso "Esta factura la recibió tu empresa: corresponde a Compras", con enlace a la carga de compras.
10. **El lector suma `recipient.taxCondition`** (opcional). Compras no la usa.

## Review Focus

1. **Factura B con precios con IVA incluido y sin IVA impreso por línea:** la alícuota queda la del producto (o 21, marcada) y el total guardado es el impreso (Tareas 3 y 6).
2. **Nota de crédito impresa con importes negativos:** se carga en positivo, como el resto de las NC de venta (Tarea 6).
3. **Punto de venta `00003` en el archivo y `3` en la base:** se encuentra; `10000` o más no existe y se avisa con enlace (Tarea 6).
4. **La misma factura cargada dos veces, o dos guardados simultáneos:** una sola factura y el mensaje dice cuál ya existe (Tarea 4).
5. **Cliente con CUIT guardado con guiones (`30-54668997-9`):** se encuentra; "Crear cliente" con ese CUIT devuelve el existente en vez de fallar (Tareas 4 y 6).

---

Abreviaturas: `S` = `src/modules/commercial/features/sales/features/invoices`, `P` = `src/modules/commercial/features/purchases/features/invoices`, `DR` = `src/modules/commercial/shared/document-reading`, `DRC` = `src/modules/commercial/shared/components/document-reading`, `DA` = `src/shared/lib/document-ai`.

### Task 1: Piezas compartidas de lectura (refactor sin cambio de comportamiento)

**Files:**
- Move (`git mv`, con sus tests): `P/create/reading-requests.ts` → `DR/reading-requests.ts`; `P/create/single-save.ts` → `DR/single-save.ts`; `P/create/components/{_FilePreview,_ReadingError,_ReviewHint,_OptionSelect,_TotalMismatchDialog}.tsx` → `DRC/`
- Create: `DR/reading-input.server.ts` (con `import 'server-only'`), `DR/review-marks.ts`, `DR/types.ts`, `DR/reading-helpers.ts` · Tests: `DR/reading-input.server.test.ts`, `DR/review-marks.test.ts`
- Modify: `P/create/reading-actions.server.ts`, `P/create/reading.types.ts`, `P/shared/reading-review.ts`, `P/shared/total-check.ts`, `P/shared/from-reading.ts` y los imports de compras que cambien

**Interfaces — Produces:**

```ts
// DR/types.ts
export interface OfferedAlternative { id: DocumentAiAlternative; label: string }
export interface TotalCheck { calculated: number; printed: number; difference: number; matches: boolean }
export const PRINTED_TOTAL_TOLERANCE = 1;
// DR/reading-input.server.ts: las tres funciones que hoy son internas de readPurchaseInvoiceFile, sin cambios
export function readUploadedFile(formData: FormData): File; // misma validación y errores de hoy
export function parseAlternative(formData: FormData): DocumentAiAlternative | undefined;
export function offerAlternative(code: DocumentAiErrorCode, used: DocumentAiAlternative | undefined): OfferedAlternative | null;
// DR/review-marks.ts
export type ReviewKeyOf<H extends string> = H | `line:${string}`;
export function makeReviewMarks<H extends string>(table: Record<ReviewField, { keys: H[]; label: string }>): {
  headerMarks; lineMarks; marksAfterConversion; reviewKeyOf; pendingReviewLabels; // mismas firmas que hoy en P/shared/reading-review.ts, con ReviewKeyOf<H>
};
export const lineKey: (rowId: string) => `line:${string}`;
// DR/reading-helpers.ts: movidas tal cual desde P/shared/from-reading.ts
export { roundTo, toCents, withPositiveCreditNote };
// applyDiscounts/absorbDiscount/draftLine se quedan en compras: trabajan sobre líneas convertidas a pesos
// DR/reading-requests.ts: genérico en el resultado
export function sendReading<R>(request, deps: { prepare; send: (formData: FormData) => Promise<R> }): Promise<R>;
```

Decisiones:
- Si la firma real de una función movida difiere de lo escrito arriba, manda la real: esta tarea no cambia comportamiento.
- `P/shared/reading-review.ts` queda como `export const { headerMarks, ... } = makeReviewMarks(PURCHASE_REVIEW_TABLE)` y exporta `ReviewKey = ReviewKeyOf<'supplierId' | ...>`, para que compras no cambie sus llamadas.
- `TOTAL_TOLERANCE` de `P/shared/amounts.ts` pasa a ser `PRINTED_TOTAL_TOLERANCE` reexportado; `checkPrintedTotal` de compras devuelve `TotalCheck` de `DR/types.ts`.

- [ ] **Step 1:** Mover y crear los archivos; actualizar imports de compras.
- [ ] **Step 2: Tests nuevos:** `makeReviewMarks` con una tabla de prueba devuelve las claves de cabecera y la etiqueta pendiente; `offerAlternative('SCANNED_PDF', undefined)` con proveedor MiniMax y clave de Claude → `{ id: 'anthropic', label: 'Claude' }` (moviendo los casos que hoy cubre `P/create/reading-actions.server.test.ts`, no duplicándolos).
- [ ] **Step 3:** `npx vitest run` → todos los tests de compras siguen pasando sin cambiar sus aserciones; `npm run check-types` sin errores nuevos (base: 189).
- [ ] **Step 4:** Commit `refactor(commercial): piezas de lectura de comprobantes compartidas`.

### Task 2: El lector lee también ventas

**Files:**
- Modify: `DA/invoice-schema.ts`, `DA/normalize.ts`, `DA/invoice-prompt.ts`, `P/shared/reading-review.ts` (tabla) · Test: `DA/normalize.test.ts`, `DA/__fixtures__/raw-invoice.ts`

**Interfaces — Produces:**
- `REVIEW_FIELDS` suma `'customer'`. `rawInvoiceSchema.recipient` suma `taxCondition` con el mismo enum que `issuer.taxCondition`.
- `ReadInvoice['recipient']` = `{ name: string | null; taxId: string | null; taxCondition: SupplierTaxCondition | null }`.
- Compras mapea `customer: { keys: [], label: 'cliente' }`.

Decisiones:
- Prompt neutro: "Leés comprobantes argentinos (facturas, notas de crédito y de débito)". `issuer` es quien emite el comprobante (encabezado); `recipient`, a quien se le emite, con su condición frente al IVA si está impresa (si no, `UNKNOWN`). El resto de las reglas de la parte 1 no cambia.
- CUIT del receptor: 11 dígitos con dígito verificador inválido → `taxId: null` y `'customer'` en `doubtful`. 7 u 8 dígitos (DNI) → `taxId: null` sin marca. Hoy se descarta sin marcar.

- [ ] **Step 1: Tests que fallan** en `normalize.test.ts`: `recipient.taxCondition: 'RESPONSABLE_INSCRIPTO'` se conserva y `'UNKNOWN'` da `null`; receptor `'30-54668997-8'` (verificador inválido) → `taxId: null` y `doubtful` contiene `'customer'`; receptor `'28123456'` → `taxId: null` y `doubtful` no contiene `'customer'`.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementar. **Step 4:** `npx vitest run src/shared/lib/document-ai P` → PASS (los tests de compras no cambian salvo fixtures con el campo nuevo).
- [ ] **Step 5:** Commit `feat(document-ai): condición fiscal y CUIT del receptor`.

### Task 3: Total impreso en el cálculo de venta y datos de guardado compartidos

**Files:**
- Modify: `S/shared/invoice-calculations.ts`, `S/list/actions.server.ts` (`createInvoice`, `updateInvoice`)
- Create: `S/shared/invoice-record.ts` · Tests: `S/shared/invoice-calculations.test.ts`, `S/list/invoice-write.test.ts`

**Interfaces — Produces:**

```ts
// invoice-calculations.ts
export interface InvoiceAmountsInput { /* lo de hoy */ printedTotal?: number | null }
// invoice-record.ts: lo que hoy arman createInvoice y updateInvoice a mano a partir de computeInvoiceAmounts
export function invoiceAmountsRecord(
  input: Pick<CreateInvoiceInput, 'lines' | 'globalDiscountPercent'>,
  amounts: ReturnType<typeof computeInvoiceAmounts>,
): { header: SalesInvoiceAmountsData; lines: SalesInvoiceLineData[] };
```

Decisiones:
- `printedTotal`: solo en `currency === 'ARS'`. Si `0 < |printedTotal - total| <= PRINTED_TOTAL_TOLERANCE`, la diferencia se suma al `subtotal` y al `total` de la línea con mayor `total` (la primera si empatan) y a `subtotal`/`total` de la factura. El IVA no se toca. Fuera de ese rango, o en USD, el resultado es idéntico a no mandarlo.
- `header` incluye `subtotal`, `netTaxed`, `netNonTaxed: 0`, `netExempt: 0`, `vatAmount`, `total`, descuentos globales, `totalBeforeDiscount`, `discountTotal`, `currency`, `exchangeRate`, `foreignTotal` como `Prisma.Decimal`, igual que hoy.
- `updateInvoice`: si la factura tiene `cae`, rechaza un `voucherType` distinto con "No se puede cambiar el tipo de una factura ya emitida" y calcula con `printedTotal: Number(invoice.total)`. Sin `cae`, igual que hoy.

- [ ] **Step 1: Tests de caracterización primero** (`invoice-write.test.ts`, mock de prisma con `$transaction(cb => cb(tx))`, patrón de `P/create/reading-actions.server.test.ts`): `createInvoice` de una Factura A de 2 líneas manda a `tx.salesInvoice.create` el mismo `data` que hoy (guardar el objeto esperado en el test); `updateInvoice` ídem con `tx.salesInvoice.update`. Corren en verde **antes** de refactorizar.
- [ ] **Step 2: Tests que fallan:** `computeInvoiceAmounts` Factura A, 3 líneas de `1 × 33,33` IVA 21 → total 120,99; con `printedTotal: 121` → total 121, la diferencia 0,01 queda en el neto de la línea 1 y el IVA sigue igual; con `printedTotal: 122,50` → total 120,99; Factura B con `printedTotal` a 0,40 del calculado → total igual al impreso; USD con `printedTotal` → sin cambios. `updateInvoice` con `cae` y otro `voucherType` → lanza el mensaje; con `cae` y total guardado 121 → guarda 121.
- [ ] **Step 3:** → FAIL. **Step 4:** Implementar; `createInvoice` y `updateInvoice` usan `invoiceAmountsRecord`. **Step 5:** → PASS, incluidos los de caracterización sin tocar.
- [ ] **Step 6:** Commit `feat(sales): total impreso en el cálculo de la factura de venta`.

### Task 4: Guardar una factura ya emitida y crear el cliente leído

**Files:**
- Create: `S/create/issued-actions.server.ts`, `S/create/customer-actions.server.ts` · Tests: `S/create/issued-actions.server.test.ts`, `S/create/customer-actions.server.test.ts`
- Modify: `S/shared/validators.ts`, `S/shared/types.ts`

**Interfaces — Produces:**

```ts
// validators.ts
export const createIssuedInvoiceSchema = createInvoiceSchema.safeExtend({ // Zod 4: .extend() falla sobre un esquema con refine
  number: z.coerce.number().int().min(1).max(99999999),
  cae: z.string().regex(/^\d{14}$/, 'El CAE tiene 14 dígitos').nullable(),
  caeExpiryDate: z.coerce.date().nullable(),
  printedTotal: z.coerce.number().nullable(),
}); // + refine: cae y caeExpiryDate van juntos (path 'caeExpiryDate', "Cargá el vencimiento del CAE")
export type CreateIssuedInvoiceInput = z.infer<typeof createIssuedInvoiceSchema>;
export const newCustomerSchema = z.object({
  name: z.string().trim().min(1, 'Ingresá el nombre'),
  taxId: z.string().trim(), // '' o CUIT de 11 dígitos válido (normalizeCuit)
  taxCondition: z.enum(['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTISTA', 'EXENTO', 'CONSUMIDOR_FINAL']),
});
// types.ts
export type CustomerSelectItem = { id: string; name: string; taxId: string | null; email: string | null };
// issued-actions.server.ts
export function createIssuedInvoice(data: unknown): Promise<ActionResult<{ id: string }>>;
// customer-actions.server.ts
export function createCustomerFromReading(data: unknown): Promise<ActionResult<CustomerSelectItem>>;
```

Decisiones:
- `createIssuedInvoice`: permiso `commercial.invoices` `create`. Punto de venta activo de la empresa (si no: "El punto de venta no existe o está inactivo"); cliente de la empresa. **Sin `validateVoucherType`** (Decisión 2). `RECIBO` → "Los recibos no se cargan como factura". POS con `afipEnabled` y sin CAE → "El punto de venta {0003} emite con AFIP: cargá el CAE y su vencimiento".
- Duplicado: antes de crear, `salesInvoice.findFirst({ pointOfSaleId, voucherType, number })`; si existe, o si el create da `P2002`, `UserFacingError` "Ya existe la {Factura A} {0003-00012977}". `fullNumber` = punto de venta en 4 dígitos + número en 8 (mismo formato que `createInvoice`).
- Ignora `quoteLineId` (lo guarda `null`) y `originalInvoiceId` se respeta como hoy. Guarda `status: 'DRAFT'`, `cae`, `caeExpiryDate` y `createdBy`; importes con `computeInvoiceAmounts({ ..., printedTotal })` + `invoiceAmountsRecord`.
- `createCustomerFromReading`: permiso `commercial.clients` `create`. Si ya hay un cliente de la empresa con ese CUIT (comparando con y sin guiones), devuelve **ese** cliente. Mismo nombre con otro CUIT → "Ya existe un cliente llamado {nombre}". Crea con `createClient` (de `clients/features/list/actions.server.ts`) y el CUIT solo con dígitos; un error inesperado → "No se pudo crear el cliente. Probá de nuevo.".

- [ ] **Step 1: Tests que fallan** (`issued-actions`): sin permiso no toca prisma; guarda `number` 12977, `fullNumber` `'0003-00012977'`, `cae` y `caeExpiryDate` del input; cliente RI con Factura B se guarda igual (sin validar letra); POS con `afipEnabled` sin CAE → `{ ok: false }` con el mensaje; CAE de 13 dígitos → `{ ok: false }`; duplicado existente → `{ ok: false, error: 'Ya existe la Factura A 0003-00012977' }` y no llama a `create`; `P2002` en el create → el mismo mensaje; POS de otra empresa → `{ ok: false }`.
- [ ] **Step 2: Tests que fallan** (`customer-actions`): CUIT `'30546689979'` con un cliente guardado como `'30-54668997-9'` → devuelve ese cliente y `createClient` no se llama; CUIT con verificador inválido → `{ ok: false }`; nombre repetido → mensaje; alta nueva guarda `taxId: '30546689979'` y `taxCondition`.
- [ ] **Step 3:** → FAIL. **Step 4:** Implementar. **Step 5:** → PASS.
- [ ] **Step 6:** Commit `feat(sales): guardar facturas ya emitidas y crear el cliente leído`.

### Task 5: Acciones de lectura y adjunto de venta

**Files:**
- Create: `S/create/reading-actions.server.ts`, `S/create/reading.types.ts` · Test: `S/create/reading-actions.server.test.ts`

**Interfaces — Produces:**

```ts
export type ReadSalesInvoiceResult =
  | { ok: true; data: { reading: ReadInvoice; companyTaxId: string | null; duplicate: { id: string; fullNumber: string } | null } }
  | { ok: false; error: string; alternative: OfferedAlternative | null };
export function readSalesInvoiceFile(formData: FormData): Promise<ReadSalesInvoiceResult>;
export function attachSalesInvoiceFile(invoiceId: string, formData: FormData): Promise<ActionResult<null>>;
```

Decisiones:
- Igual que `readPurchaseInvoiceFile`/`attachPurchaseInvoiceFile` (usando `DR/reading-input.server.ts`), con permiso `commercial.invoices` `create`, `prisma.salesInvoice` y `documentType: 'facturas-venta'`.
- `duplicate`: punto de venta activo de la empresa con `number === Number(reading.pointOfSale)`, y factura con ese `pointOfSaleId`, `voucherType` y `number`. Sin punto de venta o sin número → `null`.
- `revalidatePath('/dashboard/commercial/invoices')` después de adjuntar.

- [ ] **Step 1: Tests que fallan:** sin permiso no llama al lector; lectura con punto de venta `'00003'` y factura existente en el POS 3 → `duplicate.id`; `REFUSED` → `alternative.id` `'anthropic-backup'` y el lector se llamó una vez; adjuntar a una factura de otra empresa o confirmada → `{ ok: false }` y `uploadFile` no se llama; si `updateMany` devuelve 0, se borra el archivo subido.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(sales): acciones para leer y adjuntar la factura de venta`.

### Task 6: De la lectura al formulario de venta

**Files:**
- Create: `S/shared/sale-from-reading.ts`, `S/shared/sale-reading-review.ts`, `S/shared/sale-product-fill.ts` · Tests: `S/shared/sale-from-reading.test.ts`, `S/shared/sale-product-fill.test.ts`

**Interfaces — Consumes:** `DR/reading-helpers.ts`, `DR/review-marks.ts` (Tarea 1); `ReadInvoice` (Tarea 2); `CustomerSelectItem` (Tarea 4).

**Interfaces — Produces:**

```ts
export type SaleReviewKey = ReviewKeyOf<'customerId' | 'voucherType' | 'pointOfSaleId' | 'number' | 'issueDate' | 'dueDate' | 'cae' | 'currency' | 'printedTotal'>;
export interface IssuedFields { number: string; cae: string; caeExpiryDate: Date | undefined }
export interface NewCustomerData { name: string; taxId: string; taxCondition: CustomerTaxCondition | null }
export interface SaleReadingResult {
  values: Partial<InvoiceFormData>;   // InvoiceFormData de S/shared/types.ts
  issued: IssuedFields;
  review: ReviewField[];
  lineReview: number[];          // índices de líneas a revisar
  blockers: string[];            // motivos que impiden guardar desde archivo
  notices: string[];
  newCustomer: NewCustomerData | null;
  missingPointOfSale: string | null; // número leído, para el aviso con enlace
  wrongCompany: 'RECEIVED_BY_US' | 'OTHER_ISSUER' | null;
  printedTotal: number | null;
}
export function saleFormFromReading(read: ReadInvoice, ctx: {
  companyTaxId: string | null;
  customers: CustomerSelectItem[];
  pointsOfSale: { id: string; number: number; afipEnabled: boolean }[];
  products: SaleProductItem[];
}): SaleReadingResult;
export type SaleProductItem = Awaited<ReturnType<typeof getActiveProducts>>[number]; // getActiveProducts de S/create/helpers.server.ts, import de tipo
// sale-product-fill.ts: al elegir producto en una línea leída solo completa lo vacío (como P/shared/product-fill.ts)
export function saleCatalogValues(line, product, isFromReading: boolean, filled): Partial<InvoiceFormData['lines'][number]>;
```

Decisiones (cada una con su test):
- Primero `withPositiveCreditNote` de `DR`. Líneas con importe negativo en una factura o ND (descuentos): no van como líneas; la suma en positivo va a `globalDiscountAmount` (en la moneda de la factura) y se agrega el aviso "Se cargó un descuento de {importe} como descuento general: revisalo".
- Cliente: CUIT del receptor contra `customers[].taxId` comparando dígitos. Sin coincidencia → `customerId: ''`, `'customer'` en `review` y `newCustomer` con la condición leída; si no se leyó: A → `RESPONSABLE_INSCRIPTO`, B o C → `null`. `NO_RESPONSABLE` → `null`.
- Punto de venta: `Number(read.pointOfSale)` entre los activos. Si no está o es mayor a 9999 → `pointOfSaleId: ''`, `missingPointOfSale` con el número leído y marca.
- `issued.number`: el número sin ceros a la izquierda. `issued.cae` y `caeExpiryDate` tal cual; sin CAE leído y POS con `afipEnabled` → marca `'cae'`.
- Líneas: `unitPrice` el impreso (en B ya trae IVA). `vatRate`: C → `'0'`; A → el leído si es 0, 10.5, 21 o 27, si no `''` y marca; B → el del producto o `'21'`, y marca. Cantidad no leída → `''` y marca.
- Producto: único producto cuyo `code` o `name` (trim, minúsculas) coincide con el código o la descripción leída; si no hay uno solo → `productId: ''` y la línea marcada.
- Moneda: `USD` → `currency: 'USD'`, `exchangeRate` el leído o `''` con marca `'currency'`. `OTHER` → bloqueo "La factura está en una moneda que no se puede cargar (solo pesos o dólares)".
- Bloqueos (texto exacto): percepciones con importe → "Trae percepciones ({IIBB 3 %, …}): el formulario de venta todavía no las admite"; líneas no gravadas o exentas → "Trae importes no gravados o exentos: el formulario de venta todavía no los admite"; `RECIBO` → "Es un recibo, no una factura".
- `wrongCompany`: receptor = empresa → `'RECEIVED_BY_US'`; emisor leído y distinto de la empresa → `'OTHER_ISSUER'`.
- `printedTotal`: `read.total` en positivo.
- `sale-reading-review.ts`: tabla de `makeReviewMarks` con `customer` → `customerId` ("cliente"), `number` → `pointOfSaleId` y `number`, `cae` → `cae` ("CAE y vencimiento"), `currency` → `currency`, `total` → `printedTotal`, `perceptions` → `[]`.

- [ ] **Step 1: Tests que fallan** con lecturas armadas a mano: Factura A completa → todos los valores, sin bloqueos; Factura B de un producto existente con IVA 10,5 → `vatRate: '10.5'` y la línea marcada; NC con importes negativos → cantidades y precios positivos; cliente guardado `'30-54668997-9'` y leído `'30546689979'` → `customerId` encontrado; cliente inexistente → `newCustomer` con `RESPONSABLE_INSCRIPTO` en una A sin condición leída; POS `'00003'` con POS 3 → encontrado; POS `'10003'` → `missingPointOfSale: '10003'`; percepción IIBB 4.500 → bloqueo con "IIBB"; moneda `OTHER` → bloqueo; receptor = empresa → `'RECEIVED_BY_US'`; dos productos con el mismo nombre → sin producto y línea marcada; Factura A con una línea de \`-1.000\` → 1 línea menos y \`globalDiscountAmount: '1000'\`.
- [ ] **Step 2: Tests que fallan** (`saleCatalogValues`): línea leída con precio impreso → elegir producto no pisa el precio ni el IVA; línea leída sin precio → toma `salePrice`; línea manual → toma todo del producto.
- [ ] **Step 3:** → FAIL. **Step 4:** Implementar. **Step 5:** → PASS.
- [ ] **Step 6:** Commit `feat(sales): de la lectura al formulario de venta`.

### Task 7: Modo "ya emitida" en el formulario de venta

**Files:**
- Create en `S/create/components/`: `_IssuedVoucherFields.tsx`, `_SalesReadingNotices.tsx`, `_CreateCustomerFromReading.tsx`, `_ApplyProductToLines.tsx`, `_SalesPrintedTotal.tsx`; `S/create/hooks/useSalesReadingReview.ts`, `S/create/hooks/useSaveIssuedInvoice.ts`
- Modify: `S/create/components/_InvoiceForm.tsx`, `S/create/components/_InvoiceCurrencyFields.tsx`, `S/shared/validators.ts` (`invoiceFormSchema`), `S/edit/EditInvoice.tsx`

**Interfaces — Consumes:** Tareas 1, 3, 4, 5, 6.

**Interfaces — Produces:**

```ts
// _InvoiceForm suma dos props opcionales
issued?: { values: IssuedFields; readOnly: boolean };
reading?: { result: SaleReadingResult; file: File };
// invoiceFormSchema suma, opcionales: issuedNumber, cae, caeExpiryDate (los valida createIssuedInvoiceSchema en el servidor)
```

Decisiones:
- Con `issued`: `_IssuedVoucherFields` muestra punto de venta, número, CAE y vencimiento del CAE; editables si `readOnly` es falso, texto si es verdadero. El tipo de comprobante lista todas las facturas, NC y ND (sin `RECIBO`) y **no se resetea** al cambiar el cliente. No se muestran `_QuotePendingPanel` ni el armado desde presupuesto. `_InvoiceCurrencyFields` no precarga la cotización.
- Con `reading`: marcas "Revisá este dato" hasta que el usuario toca el campo (`useSalesReadingReview`, misma mecánica que `P/create/hooks/useReadingReview.ts`); `_SalesReadingNotices` muestra bloqueos (guardar deshabilitado mientras haya), duplicado con enlace a `/dashboard/commercial/invoices/{id}`, punto de venta faltante con enlace a `/dashboard/commercial/points-of-sale`, `RECEIVED_BY_US` con enlace a `/dashboard/commercial/purchases/new?origen=archivo`, `OTHER_ISSUER` y cliente nuevo con "Crear cliente" (requiere `commercial.clients` `create`; al crearlo queda elegido sin perder lo corregido).
- `_ApplyProductToLines`: con líneas sin producto, un selector de producto y "Aplicar a las {n} líneas sin producto", que usa `saleCatalogValues` en cada una.
- `_SalesPrintedTotal`: total calculado junto al impreso; más de $1 de diferencia abre `_TotalMismatchDialog` antes de guardar.
- Guardar con `issued` en alta: `useSaveIssuedInvoice` arma el input de `createIssuedInvoice` como `{ ...valores, number: issuedNumber, cae: cae || null, caeExpiryDate: caeExpiryDate ?? null, printedTotal }` y usa `createSingleSave` con `createIssuedInvoice` y, si hay archivo, `attachSalesInvoiceFile`. Si falla solo el adjunto: "La factura se guardó, pero no se pudo adjuntar el archivo. Podés subirlo desde el detalle." e ir al detalle; nunca volver a crear. Botón deshabilitado desde el primer clic.
- `EditInvoice`: si la factura tiene `cae`, pasa `issued` con `readOnly: true` y deshabilita el tipo de comprobante. Guardar sigue usando `updateInvoice`.
- Las partes nuevas van en los componentes nuevos; `_InvoiceForm.tsx` solo los conecta.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2:** `npm run check-types` (sin errores nuevos), `npm run lint` (sin errores nuevos en los archivos tocados), `npx vitest run` → PASS.
- [ ] **Step 3:** La carga manual de una factura de venta (sin archivo) se comporta igual que antes: verificarlo en el navegador en la Tarea 8.
- [ ] **Step 4:** Commit `feat(sales): modo factura ya emitida en el formulario de venta`.

### Task 8: Pantalla de carga desde archivo

**Files:**
- Create: `S/create/components/_SalesInvoiceFromFile.tsx`
- Modify: `S/create/CreateInvoice.tsx`, `S/list/InvoicesList.tsx`, `src/app/(core)/dashboard/commercial/invoices/new/page.tsx`, `P/create/components/_ReadingNotices.tsx` (enlace a ventas con `?origen=archivo`)

Decisiones:
- "Cargar desde archivo" enlaza a `/dashboard/commercial/invoices/new?origen=archivo` desde el listado y desde "Nueva factura". Visible solo con `commercial.invoices` `create` y `getDocumentAiConfig()` no nulo. `origen` y `fromQuote` no se combinan: con `origen=archivo` se ignora `fromQuote`.
- `_SalesInvoiceFromFile` replica los estados de `P/create/components/_PurchaseInvoiceFromFile.tsx` (elegir → leyendo con "Cancelar" → revisar, o error con "Reintentar", "Cargar a mano" y "Leer con {label}" tras la autorización en `AlertDialog`), con los componentes de `DRC`. "Cargar a mano" sigue con el archivo a la vista y el formulario en modo emitida vacío.
- Debajo del selector: "El archivo se envía a {Claude | MiniMax} para leerlo."

- [ ] **Step 1:** Implementar pantalla y enlaces.
- [ ] **Step 2:** `npm run check-types`, `npm run lint`, `npx vitest run` → PASS.
- [ ] **Step 3: Verificar en el navegador** con el lector simulado (sin gastar API) y la base aislada `contable_ai`: Factura A completa → guardar → detalle con número, CAE y archivo; Factura B; cliente inexistente → crear cliente; punto de venta inexistente; percepciones (guardar bloqueado); duplicado; total con 0,40 de diferencia (guarda el impreso) y con 5 de diferencia (pide confirmar); recibida por la empresa (enlace a compras); autorización de otro modelo (cancelar no envía nada); fallo del adjunto (una sola factura); doble clic en Guardar; editar el borrador guardado (número y CAE fijos, total igual); alta manual sin archivo igual que antes; ancho de celular. Capturas de escritorio y celular.
- [ ] **Step 4:** Commit `feat(sales): cargar factura de venta desde archivo`.

### Task 9: Documentación y guía

**Files:**
- Create: `src/modules/help/features/guide/components/_SalesInvoiceFromFileGuide.tsx`
- Modify: `src/modules/help/features/guide/components/_CommercialGuide.tsx` (renderizarla después de "Facturas de Venta"), `docs/modules/commercial.md`, `docs/architecture/project-structure.md` (`commercial/shared/document-reading`)

Decisiones:
- La guía explica: qué es una factura "ya emitida" (no pide CAE ni cambia el número), qué se revisa, qué pasa si falta el punto de venta o el cliente, por qué se bloquean percepciones y exentos, que confirmar descuenta stock y genera el asiento como cualquier factura (si la mercadería ya salió con un remito no vinculado, revisar el stock), y que el archivo se envía a Claude o MiniMax.
- `docs/modules/commercial.md`: flujo, acciones nuevas, permisos y las Decisiones 1 a 9.

- [ ] **Step 1:** Escribir. **Step 2:** `npm run lint` sin errores nuevos. **Step 3:** Commit `docs: carga de facturas de venta desde archivo`.
