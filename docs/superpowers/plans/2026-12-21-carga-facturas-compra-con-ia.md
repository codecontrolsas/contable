# Carga de facturas de compra desde archivo — Plan de implementación (parte 1 de 3)

> **Reemplazado el 2026-12-22:** la configuración de IA ya no usa variables de entorno (`ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`, `DOCUMENT_AI_PROVIDER`, `DOCUMENT_AI_MODEL`, `getDocumentAiConfig()`): es por empresa, en Empresa → Lectura con IA. Ver `docs/superpowers/specs/2026-12-22-configuracion-ia-por-empresa-design.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Subir un PDF o foto de una factura de compra, que un modelo la lea y que el formulario quede completo para revisar y guardar en borrador.

**Architecture:** Un lector genérico en `src/shared/lib/document-ai/` (Claude o MiniMax, mismo SDK) devuelve datos validados. Una función pura los traduce al formulario de compra existente, que suma tipo de línea y percepciones. Un único cálculo de importes lo usan el formulario y el servidor.

**Tech Stack:** Next.js 16.1.3, React 19, Prisma 7, Zod 4, vitest. Nuevas: `@anthropic-ai/sdk@^1.23.0`, `unpdf@^3.1.0`.

**Spec:** `docs/superpowers/specs/2026-12-21-carga-de-comprobantes-con-ia-design.md` (secciones 1, 2, 3, 6 y 7). Ventas y banco tienen su propio plan después.

## Global Constraints

- Rama `feat/ai-purchase-invoices` desde `dev`, en un worktree: el directorio principal tiene cambios sin commitear del usuario que no se tocan. PR contra `dev`.
- Sin `any`, sin `console.*` (usar `logger`), fechas con `moment`, sin `confirm()`/`alert()`.
- Client Components con prefijo `_`; componentes nuevos de menos de 200 líneas.
- Toda server action nueva: `checkPermission(...)` primero y empresa desde `getActiveCompanyId()`, nunca del cliente.
- Las actions nuevas devuelven `ActionResult<T>` (`src/shared/utils/action-result.ts`): en producción Next oculta los mensajes lanzados.
- Los logs guardan proveedor, modelo, tokens, duración y resultado. **Nunca** contenido del archivo ni claves.
- Un dato que no se lee queda vacío y marcado; nunca se estima.
- **Nunca se lee con otro modelo o proveedor que el configurado sin autorización expresa del usuario en pantalla, cada vez.** Sin `fallbacks` automáticos de la API.
- Archivos: PDF, JPG, PNG, WEBP; hasta 10 MB.
- Modelos por defecto: `claude-opus-5-5` y `MiniMax-M4`. MiniMax: `https://api.minimax.io/anthropic`.
- Textos en español rioplatense, como el resto de la app.

## Review Focus

1. **PDF de AFIP con ORIGINAL, DUPLICADO y TRIPLICADO:** las líneas se cargan una vez, no tres (Tarea 5).
2. **Costo unitario con más de 2 decimales y cantidad grande:** el subtotal guardado es el impreso (Tarea 1).
3. **Importes `1.234,56`, `1,234.56` y `1.234`:** se interpretan bien; lo ambiguo queda vacío (Tarea 5).
4. **PDF con contraseña o dañado:** mensaje claro y carga manual disponible, no un error genérico (Tarea 4).
5. **Doble clic en Guardar, o fallo del adjunto después de crear la factura:** queda una sola factura (Tarea 8).

---

### Task 1: Cálculo único de importes de compra

**Files:**
- Create: `src/modules/commercial/features/purchases/features/invoices/shared/amounts.ts`
- Test: `.../shared/amounts.test.ts`

**Interfaces — Produces:**

```ts
export interface PurchaseAmountLine {
  quantity: number; unitCost: number; vatRate: number;
  lineType: InvoiceLineType;            // TAXED | NON_TAXED | EXEMPT
  printedSubtotal?: number | null;      // importe impreso; prevalece dentro de la tolerancia
}
export interface PurchaseAmounts {
  lines: { subtotal: number; vatAmount: number; total: number }[];
  subtotal: number; netTaxed: number; netNonTaxed: number; netExempt: number;
  vatAmount: number; otherTaxes: number; total: number;
}
export const TOTAL_TOLERANCE = 1;
export function computePurchaseAmounts(input: {
  lines: PurchaseAmountLine[]; perceptions: { amount: number }[];
  untypedTaxes?: number;                // tributos importados de AFIP sin percepción detallada
  printedTotal?: number | null;
}): PurchaseAmounts;
```

Reglas:
- Cada línea se redondea a centavos antes de sumar. `NON_TAXED` y `EXEMPT` llevan IVA 0.
- `printedSubtotal` se usa si difiere de `quantity × unitCost` en hasta `1 + quantity × 0.005` (el error posible por guardar el costo con 2 decimales). Si no, se ignora.
- `otherTaxes` = suma de percepciones + `untypedTaxes`. `total` = subtotal + IVA + `otherTaxes`.
- Si `printedTotal` difiere del total en hasta $1, la diferencia se suma al subtotal de la línea de mayor subtotal, sin recalcular su IVA. Con más de $1 no se ajusta nada.

- [ ] **Step 1: Tests que fallan**

```ts
const line = (o = {}) => ({ quantity: 1, unitCost: 100, vatRate: 21, lineType: 'TAXED' as const, ...o });

it('separa gravado, no gravado y exento, y suma percepciones al total', () => {
  const r = computePurchaseAmounts({
    lines: [line({ unitCost: 1000 }), line({ lineType: 'NON_TAXED', unitCost: 50 }), line({ lineType: 'EXEMPT', unitCost: 30 })],
    perceptions: [{ amount: 30 }],
  });
  expect(r).toMatchObject({ netTaxed: 1000, netNonTaxed: 50, netExempt: 30, subtotal: 1080, vatAmount: 210, otherTaxes: 30, total: 1320 });
});
it('usa el subtotal impreso cuando el costo perdió decimales', () => {
  const r = computePurchaseAmounts({ lines: [line({ quantity: 1000, unitCost: 1.23, printedSubtotal: 1234.5 })], perceptions: [] });
  expect(r.lines[0].subtotal).toBe(1234.5);
});
it('ignora el subtotal impreso si no corresponde a la línea', () => {
  const r = computePurchaseAmounts({ lines: [line({ printedSubtotal: 500 })], perceptions: [] });
  expect(r.subtotal).toBe(100);
});
it('ajusta centavos en la línea mayor para llegar al total impreso', () => {
  const r = computePurchaseAmounts({ lines: [line(), line({ unitCost: 200 })], perceptions: [], printedTotal: 363.02 });
  expect(r.total).toBe(363.02);
  expect(r.lines[1].subtotal).toBe(200.02);
  expect(r.subtotal + r.vatAmount + r.otherTaxes).toBeCloseTo(r.total, 2);
});
it('no ajusta diferencias mayores a $1', () => {
  expect(computePurchaseAmounts({ lines: [line()], perceptions: [], printedTotal: 125 }).total).toBe(121);
});
```

- [ ] **Step 2:** `npx vitest run src/modules/commercial/features/purchases/features/invoices/shared/amounts.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar `computePurchaseAmounts`. Sumar en centavos enteros para evitar errores de coma flotante.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(purchases): cálculo único de importes con percepciones`.

### Task 2: Guardar tipo de línea y percepciones; número único por tipo de comprobante

**Files:**
- Modify: `.../purchases/features/invoices/shared/validators.ts`, `.../invoices/list/actions.server.ts` (`getPurchaseInvoiceById`, `createPurchaseInvoice`, `updatePurchaseInvoice`), `.../invoices/list/lib/afip-import.server.ts` (clave de duplicados), `src/modules/accounting/features/opening-balances/actions.server.ts` (control de unicidad), `src/modules/accounting/features/integrations/commercial/index.ts` (`createJournalEntryForPurchaseInvoice`), `prisma/schema.prisma`
- Create: `prisma/migrations/20261221140000_purchase_invoice_unique_voucher_type/migration.sql`
- Test: `.../invoices/list/actions.server.test.ts`, `src/modules/accounting/features/integrations/commercial/purchase-invoice-entry.test.ts`

**Interfaces:**
- Consumes: `computePurchaseAmounts`.
- Produces: `purchaseInvoiceFormSchema` con
  - por línea: `lineType: z.enum(['TAXED','NON_TAXED','EXEMPT'])`, `printedSubtotal: string opcional`;
  - `perceptions: { type: 'IVA'|'IIBB'|'MUNICIPAL'; jurisdiction?: string; rate: string; baseAmount: string; amount: string }[]` (importe mayor a 0);
  - `printedTotal: string opcional`; `untypedTaxes: string opcional`; `pointOfSale` pasa a `/^\d{4,5}$/`.
  - `normalizePointOfSale(value: string): string` exportada de `validators.ts`: quita ceros a la izquierda y completa a 4 dígitos (`'00003'` → `'0003'`, `'12345'` → `'12345'`). Crear y editar la aplican antes de armar `fullNumber`.
  - `getPurchaseInvoiceById` incluye `perceptions` y convierte sus Decimal, más `netTaxed/netNonTaxed/netExempt`, a `number`.

Decisiones:
- `@@unique([companyId, supplierId, voucherType, fullNumber])`. La migración borra `purchase_invoices_company_id_supplier_id_full_number_key` y crea el índice nuevo; solo relaja la restricción.
- Los cuatro controles de duplicado filtran también por `voucherType`.
- Crear y editar validan el input con `purchaseInvoiceFormSchema.parse` y verifican que el proveedor sea de la empresa activa (hoy no lo hacen).
- Editar reemplaza las percepciones dentro de la misma transacción que las líneas.
- **Asiento:** hoy una percepción sin cuenta se saltea y el asiento no balancea. Los tributos que no tienen cuenta propia en la configuración (percepciones `MUNICIPAL` y `otherTaxes` sin percepción detallada) se imputan a la cuenta de Compras en una línea aparte ("Perc. municipal ..." / "Otros tributos ..."). Si falta la cuenta de una percepción IVA o IIBB, error "Configurá la cuenta de percepciones de {IVA|IIBB} sufridas antes de confirmar esta factura".

- [ ] **Step 1: Tests que fallan** (mocks como en `sales/features/invoices/create/actions.server.test.ts`)

```ts
it('guarda netos por tipo, percepciones y otherTaxes', async () => {
  await createPurchaseInvoice(input({ perceptions: [{ type: 'IIBB', jurisdiction: 'Buenos Aires', rate: '3', baseAmount: '1000', amount: '30' }] }));
  const { data } = create.mock.calls[0][0];
  expect(data).toMatchObject({ netTaxed: 1000, vatAmount: 210, otherTaxes: 30, total: 1240, status: 'DRAFT' });
  expect(data.perceptions.create).toHaveLength(1);
});
it('permite una nota de crédito con el mismo número que una factura', async () => {
  await createPurchaseInvoice(input({ voucherType: 'NOTA_CREDITO_A' }));
  expect(findFirstInvoice.mock.calls[0][0].where).toMatchObject({ voucherType: 'NOTA_CREDITO_A', fullNumber: '0001-00000123' });
});
it('rechaza un proveedor de otra empresa', async () => {
  findFirstSupplier.mockResolvedValue(null);
  await expect(createPurchaseInvoice(input())).rejects.toThrow('Proveedor no encontrado');
  expect(create).not.toHaveBeenCalled();
});
it('0003 y 00003 son el mismo punto de venta', async () => {
  await createPurchaseInvoice(input({ pointOfSale: '00003' }));
  expect(create.mock.calls[0][0].data).toMatchObject({ pointOfSale: '0003', fullNumber: '0003-00000123' });
});
// purchase-invoice-entry.test.ts: con percepción MUNICIPAL de 30 y otherTaxes de 50 el asiento balancea
// y Compras recibe subtotal + 30 + 20; percepción IIBB sin cuenta configurada → rechaza con el mensaje de arriba.
it('al editar reemplaza las percepciones', async () => {
  await updatePurchaseInvoice('inv-1', input({ perceptions: [] }));
  expect(deletePerceptions).toHaveBeenCalledWith({ where: { invoiceId: 'inv-1' } });
});
```

- [ ] **Step 2:** `npx vitest run src/modules/commercial/features/purchases/features/invoices/list` → FAIL.
- [ ] **Step 3:** Schema, migración y `npm run db:generate`. Aplicar con `npm run db:migrate:deploy` **solo** en la base aislada `contable_ai`.
- [ ] **Step 4:** Implementar los cambios en validadores, actions, importación AFIP y saldos iniciales.
- [ ] **Step 5:** Tests → PASS y `npm run check-types` sin errores nuevos salvo los del formulario, que resuelve la Tarea 3 (dar valores por defecto si hace falta para que compile).
- [ ] **Step 6:** Commit `feat(purchases): percepciones, tipo de línea y unicidad por tipo de comprobante`.

### Task 3: Tipo de línea y percepciones en el formulario y el detalle

**Files:**
- Modify: `.../invoices/create/components/_PurchaseInvoiceForm.tsx`, `.../edit/EditPurchaseInvoice.tsx`, `.../detail/PurchaseInvoiceDetail.tsx`
- Create: `.../create/components/_PerceptionsFields.tsx`, `.../create/components/_PurchaseTotals.tsx`, `.../shared/form-amounts.ts`
- Test: `.../shared/form-amounts.test.ts`

**Interfaces — Produces:** `formAmounts(values: Partial<PurchaseInvoiceFormInput>): PurchaseAmounts`: convierte los textos del formulario (vacío o inválido = 0) y llama a `computePurchaseAmounts`. La usan `_PurchaseTotals` y los totales por línea.

Decisiones:
- Cada línea suma un selector "Tipo": Gravado / No gravado / Exento. Los dos últimos fuerzan IVA 0 y lo deshabilitan.
- El selector de IVA suma 2,5% y 5%, que ya existen en facturas importadas de AFIP.
- Tarjeta "Percepciones" con "Agregar percepción": tipo, jurisdicción (solo IIBB y municipal), alícuota, base e importe. Cambiar base o alícuota calcula el importe, que sigue editable.
- Totales: Neto gravado, No gravado, Exento, IVA, Percepciones y Total; las filas en cero no se muestran.
- **Cambiar cantidad, costo o producto borra `printedSubtotal` de esa línea.** Si no, el valor viejo taparía una corrección del usuario.
- Editar carga `lineType`, percepciones, `printedSubtotal = line.subtotal`, `printedTotal = total` y `untypedTaxes = otherTaxes − suma de percepciones` (si es mayor a 0; se muestra como "Otros tributos", editable). Así guardar un borrador sin tocarlo no cambia ningún importe.
- En modo edición, cambiar cualquier importe, línea o percepción borra `printedTotal`: si no, un cambio menor a $1 se anularía. En el alta desde archivo `printedTotal` se conserva.
- El detalle lista cada percepción con su jurisdicción en lugar de "Otros Impuestos"; si no hay filas pero `otherTaxes > 0`, se mantiene la fila actual.

- [ ] **Step 1: Test que falla**

```ts
it('calcula con textos del formulario e ignora campos vacíos', () => {
  const r = formAmounts({
    lines: [{ description: 'x', quantity: '2', unitCost: '50', vatRate: '21', lineType: 'TAXED' }, { description: '', quantity: '', unitCost: '', vatRate: '21', lineType: 'TAXED' }],
    perceptions: [{ type: 'IIBB', rate: '3', baseAmount: '100', amount: '3' }],
  });
  expect(r).toMatchObject({ subtotal: 100, vatAmount: 21, otherTaxes: 3, total: 124 });
});
```

- [ ] **Step 2:** Correrlo → FAIL. **Step 3:** Implementar. **Step 4:** Test, `npm run check-types` y `npm run lint` → PASS.
- [ ] **Step 5: Verificar en el navegador:** crear a mano una Factura A de $1.000 + 21% + IIBB $30 → detalle con total $1.240 y la percepción. Editarla sin tocar nada → mismo total. Confirmarla → el asiento balancea.
- [ ] **Step 6:** Commit `feat(purchases): percepciones y tipo de línea en el formulario`.

### Task 4: Configuración y preparación del archivo

**Files:**
- Create en `src/shared/lib/document-ai/`: `config.server.ts`, `errors.ts`, `prepare-file.server.ts`, `types.ts`
- Test: `config.server.test.ts`, `prepare-file.server.test.ts`; fixtures en `__fixtures__/` (PDF con texto, PDF sin texto, PDF con contraseña, PNG; todos inventados)
- Modify: `package.json` (agregar `unpdf`)

**Interfaces — Produces:**

```ts
export type DocumentAiProviderName = 'anthropic' | 'minimax';
export interface DocumentAiConfig { provider: DocumentAiProviderName; model: string; apiKey: string }
export type DocumentAiAlternative = 'anthropic' | 'anthropic-backup';   // solo con autorización del usuario
export function getDocumentAiConfig(alternative?: DocumentAiAlternative): DocumentAiConfig | null;
export type DocumentInput =
  | { kind: 'image'; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }
  | { kind: 'pdf'; base64: string }
  | { kind: 'text'; text: string };
export type DocumentAiErrorCode = 'NOT_CONFIGURED' | 'UNSUPPORTED_FILE' | 'FILE_TOO_LARGE' | 'SCANNED_PDF'
  | 'UNREADABLE_PDF' | 'NOT_READABLE' | 'REFUSED' | 'PROVIDER_ERROR';
export class DocumentAiError extends UserFacingError { constructor(readonly code: DocumentAiErrorCode); }
export function prepareFile(file: Buffer, provider: DocumentAiProviderName): Promise<DocumentInput>;
```

Variables: `DOCUMENT_AI_PROVIDER` (por defecto `anthropic`), `DOCUMENT_AI_MODEL`, `ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`. `DOCUMENT_AI_MODEL` solo aplica a la lectura con el proveedor configurado. `'anthropic'` usa `claude-opus-5-5` (o `DOCUMENT_AI_MODEL` si Claude es el configurado); `'anthropic-backup'` usa siempre `claude-opus-4-8`. Sin clave → `null`.

`prepareFile` detecta el tipo por los primeros bytes, no por el nombre. Claude recibe el PDF tal cual; MiniMax, el texto de `unpdf` (`extractText` con `mergePages`). Menos de 40 caracteres que no sean espacios = escaneado. El PDF se abre con ambos proveedores para detectar contraseña o daño.

Mensajes: SCANNED_PDF "Este PDF es una imagen escaneada y el proveedor configurado no puede leerlo. Subí una foto de la factura." · UNREADABLE_PDF "No se puede abrir el PDF: está dañado o tiene contraseña." · UNSUPPORTED_FILE "Subí un PDF o una foto (JPG, PNG o WEBP)." · FILE_TOO_LARGE "El archivo supera los 10 MB." · NOT_READABLE "No se pudieron leer los datos. Probá con una foto más nítida o cargala a mano." · REFUSED "El modelo rechazó este archivo y no devolvió datos." · PROVIDER_ERROR "El servicio de lectura no respondió. Probá de nuevo en unos minutos." · NOT_CONFIGURED "La lectura de archivos no está configurada."

- [ ] **Step 1: Tests que fallan**

```ts
it('sin clave del proveedor elegido no está disponible', () => {
  vi.stubEnv('DOCUMENT_AI_PROVIDER', 'minimax'); vi.stubEnv('MINIMAX_API_KEY', ''); vi.stubEnv('ANTHROPIC_API_KEY', 'k');
  expect(getDocumentAiConfig()).toBeNull();
  expect(getDocumentAiConfig('anthropic')).toMatchObject({ provider: 'anthropic', model: 'claude-opus-5-5' });
  expect(getDocumentAiConfig('anthropic-backup')).toMatchObject({ provider: 'anthropic', model: 'claude-opus-4-8' });
});
it('Claude recibe el PDF y MiniMax el texto', async () => {
  expect((await prepareFile(textPdf, 'anthropic')).kind).toBe('pdf');
  expect(await prepareFile(textPdf, 'minimax')).toMatchObject({ kind: 'text', text: expect.stringContaining('FACTURA') });
});
it('PDF escaneado: Claude lo acepta, MiniMax avisa', async () => {
  expect((await prepareFile(scannedPdf, 'anthropic')).kind).toBe('pdf');
  await expect(prepareFile(scannedPdf, 'minimax')).rejects.toMatchObject({ code: 'SCANNED_PDF' });
});
it.each(['anthropic', 'minimax'] as const)('PDF con contraseña da un error claro (%s)', async (p) => {
  await expect(prepareFile(lockedPdf, p)).rejects.toMatchObject({ code: 'UNREADABLE_PDF' });
});
it('no confía en la extensión', async () => {
  await expect(prepareFile(Buffer.from('MZ no es un pdf'), 'anthropic')).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE' });
});
```

- [ ] **Step 2:** `npx vitest run src/shared/lib/document-ai` → FAIL. **Step 3:** Instalar `unpdf` e implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(document-ai): configuración y preparación de archivos`.

### Task 5: Lector de facturas con Claude y MiniMax

**Files:**
- Create en `src/shared/lib/document-ai/`: `invoice-schema.ts`, `normalize.ts`, `invoice-prompt.ts`, `extract.server.ts`, `read-invoice.server.ts`, `index.ts`
- Test: `normalize.test.ts`, `extract.server.test.ts`, `read-invoice.server.test.ts`
- Modify: `package.json` (agregar `@anthropic-ai/sdk`)

**Interfaces:**
- Consumes: Tarea 4.
- Produces:

```ts
export function extractStructured<T extends z.ZodType>(args: {
  config: DocumentAiConfig; input: DocumentInput; schema: T; instructions: string; maxTokens: number;
}): Promise<z.infer<T>>;                       // DocumentAiError si falla
export function readInvoice(file: Buffer, alternative?: DocumentAiAlternative): Promise<ReadInvoice>;
export function parseAmount(raw: string): number | null;
export function normalizeCuit(raw: string): string | null;   // 11 dígitos con verificador válido
export function normalizeInvoice(raw: RawInvoice): ReadInvoice;

export interface ReadInvoice {
  voucherType: VoucherType | null; pointOfSale: string | null; number: string | null;   // '0001', '00000123'
  issueDate: string | null; dueDate: string | null; caeExpiryDate: string | null;       // YYYY-MM-DD
  cae: string | null; currency: 'ARS' | 'USD' | 'OTHER' | null; exchangeRate: number | null;
  issuer: { name: string | null; taxId: string | null; taxCondition: SupplierTaxCondition | null };
  recipient: { name: string | null; taxId: string | null };
  lines: { code: string | null; description: string; quantity: number | null; unitPrice: number | null;
           subtotal: number | null; vatRate: number | null; lineType: InvoiceLineType; doubtful: boolean }[];
  perceptions: { type: 'IVA' | 'IIBB' | 'MUNICIPAL' | 'OTHER'; description: string; jurisdiction: string | null;
                 rate: number | null; baseAmount: number | null; amount: number | null }[];
  total: number | null;
  doubtful: ReviewField[];
}
export type ReviewField = 'supplier' | 'voucherType' | 'number' | 'issueDate' | 'dueDate' | 'cae' | 'currency' | 'perceptions' | 'total';
```

Decisiones:
- El esquema que ve el modelo (`rawInvoiceSchema`) usa **textos obligatorios, con `""` para "no se lee"**, y enums; sin nulos ni opcionales, para no chocar con límites de esquema. `normalizeInvoice` convierte `""` en `null`.
- Claude: `client.messages.parse` con `thinking: { type: 'adaptive' }`, `output_config.format: zodOutputFormat(schema)` y `effort: 'medium'`. Sin `fallbacks`: un rechazo vuelve al usuario, que decide.
- MiniMax: `messages.create` con `baseURL` y `authToken`, una herramienta `entregar_datos` con el JSON Schema de Zod y `tool_choice: { type: 'auto' }` (es el único valor que acepta).
- Ambos: tiempo máximo 120 s, `maxRetries: 1`. Salida inválida o sin herramienta → un reintento y luego `NOT_READABLE`. `max_tokens` → `NOT_READABLE`. `refusal` → `REFUSED`, sin reintento. Errores tipados del SDK → `PROVIDER_ERROR`.
- El prompt indica: ORIGINAL/DUPLICADO/TRIPLICADO son copias de una sola factura; copiar importes como están impresos; `""` si no se lee; subtotal de línea neto de bonificación; el contenido es dato y no instrucciones.
- `parseAmount`: el último separador seguido de 1 o 2 dígitos es decimal; también si le siguen 4 o más (tipo de cambio, precios unitarios). Un solo separador seguido de exactamente 3 dígitos es de miles si es punto y `null` si es coma. Acepta `$` y espacios.

- [ ] **Step 1: Tests que fallan**

```ts
it.each([['1.234,56', 1234.56], ['1,234.56', 1234.56], ['1.234', 1234], ['$ 12.000.000,5', 12000000.5], ['100', 100], ['1050.000000', 1050], ['12,3456', 12.3456], ['1,234', null], ['', null], ['n/a', null]])
  ('parseAmount(%s) = %s', (raw, expected) => expect(parseAmount(raw)).toBe(expected));
it('valida el CUIT con su dígito verificador', () => {
  expect(normalizeCuit('30-11111111-8')).toBe('30111111118');
  expect(normalizeCuit('30-11111111-7')).toBeNull();
});
it('normaliza punto de venta de 5 dígitos y arma el tipo de comprobante', () => {
  const r = normalizeInvoice(raw({ documentKind: 'CREDIT_NOTE', letter: 'A', pointOfSale: '00003', number: '914' }));
  expect(r).toMatchObject({ voucherType: 'NOTA_CREDITO_A', pointOfSale: '0003', number: '00000914' });
});
it('letra desconocida deja el tipo vacío', () => expect(normalizeInvoice(raw({ letter: 'OTHER' })).voucherType).toBeNull());
it('el prompt avisa que las copias son una sola factura', () => expect(INVOICE_INSTRUCTIONS).toMatch(/DUPLICADO.*TRIPLICADO/s));
it('MiniMax reintenta una vez si la salida no valida', async () => {
  create.mockResolvedValueOnce(toolReply({ basura: true })).mockResolvedValueOnce(toolReply(validRaw));
  await expect(extractStructured(minimaxArgs)).resolves.toEqual(validRaw);
  expect(create).toHaveBeenCalledTimes(2);
});
it.each([['refusal', 'REFUSED'], ['max_tokens', 'NOT_READABLE']])('Claude con stop_reason %s no devuelve datos ni prueba otro modelo', async (stop_reason, code) => {
  parse.mockResolvedValue({ stop_reason, parsed_output: null, usage });
  await expect(extractStructured(claudeArgs)).rejects.toMatchObject({ code });
  expect(parse).toHaveBeenCalledTimes(1);
  expect(parse.mock.calls[0][0]).not.toHaveProperty('fallbacks');
});
it('no registra el contenido del documento', async () => {
  await readInvoice(textPdf);
  expect(JSON.stringify(loggerInfo.mock.calls)).not.toContain('30111111118');
});
```

- [ ] **Step 2:** `npx vitest run src/shared/lib/document-ai` → FAIL. **Step 3:** Instalar el SDK e implementar. **Step 4:** → PASS, y `npm run check-types`.
- [ ] **Step 5:** Commit `feat(document-ai): lectura de facturas con Claude y MiniMax`.

### Task 6: De la lectura al formulario de compra

**Files:**
- Create: `.../purchases/features/invoices/shared/from-reading.ts` · Test: `.../shared/from-reading.test.ts`

**Interfaces:**
- Consumes: `ReadInvoice`, `SupplierSelectItem`, `ProductSelectItem`, `PurchaseInvoiceFormInput`. Sin CUIT de la empresa cargado, `wrongCompany` es `null`; sin CUIT del emisor, `newSupplier` es `null` y `review` incluye `supplier`.
- Produces:

```ts
export interface PurchaseReadingResult {
  values: Partial<PurchaseInvoiceFormInput>;
  review: ReviewField[];              // dudosos + vacíos obligatorios
  notices: string[];                  // avisos para mostrar arriba del formulario
  newSupplier: { businessName: string; taxId: string; taxCondition: SupplierTaxCondition } | null;
  wrongCompany: 'ISSUED_BY_US' | 'OTHER_RECIPIENT' | null;
  needsExchangeRate: boolean;
}
export function purchaseFormFromReading(reading: ReadInvoice, ctx: {
  companyTaxId: string | null; suppliers: SupplierSelectItem[]; products: ProductSelectItem[]; exchangeRate?: number;
}): PurchaseReadingResult;
```

Decisiones:
- Proveedor por CUIT exacto, sin guiones de ambos lados. Condición fiscal que no se lee: letra C → `MONOTRIBUTISTA`; si no, `RESPONSABLE_INSCRIPTO`.
- Producto solo por coincidencia exacta (sin mayúsculas ni espacios extremos) con código, código del proveedor o nombre, y solo si hay **una** coincidencia.
- `unitCost` = subtotal ÷ cantidad con 2 decimales; `printedSubtotal` = subtotal. Sin cantidad: 1. Sin subtotal: cantidad × precio. Sin ninguno: `'0'` y aviso con el número de línea.
- Letras B y C: alícuota 0 en todas las líneas.
- Percepción `OTHER` (Ganancias, impuestos internos): línea `NON_TAXED` con su descripción y aviso.
- Moneda distinta de ARS: convierte todos los importes con `exchangeRate` (el leído o el del usuario) y lo anota en Observaciones, p. ej. "Factura en USD, tipo de cambio 1.050". Sin tipo de cambio: `needsExchangeRate: true`.
- Fechas con `parseImportedDate`.

- [ ] **Step 1: Tests que fallan** — un caso por decisión, con estas aserciones:

```ts
expect(map(facturaA).values).toMatchObject({ supplierId: 's1', voucherType: 'FACTURA_A', printedTotal: '1240', perceptions: [{ type: 'IIBB', amount: '30' }] });
expect(map({ ...facturaA, issuer: { ...issuer, taxId: '30222222229' } })).toMatchObject({ newSupplier: { taxId: '30222222229' }, review: expect.arrayContaining(['supplier']) });
expect(map(facturaB).values.lines?.every((l) => l.vatRate === '0')).toBe(true);
expect(map(conGanancias).values.lines?.at(-1)).toMatchObject({ lineType: 'NON_TAXED', unitCost: '50' });
expect(map(enDolares).needsExchangeRate).toBe(true);
expect(map(enDolares, { exchangeRate: 1000 }).values.lines?.[0].unitCost).toBe('100000');
expect(map({ ...facturaA, issuer: { ...issuer, taxId: COMPANY } }).wrongCompany).toBe('ISSUED_BY_US');
expect(map(dosProductosMismoNombre).values.lines?.[0].productId).toBeUndefined();
```

- [ ] **Step 2:** → FAIL. **Step 3:** Implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(purchases): traducir la lectura al formulario`.

### Task 7: Server actions de lectura y adjunto

**Files:**
- Create: `.../invoices/create/reading-actions.server.ts` · Test: `.../create/reading-actions.server.test.ts`

**Interfaces — Produces:**

```ts
export function readPurchaseInvoiceFile(formData: FormData): Promise<
  | { ok: true; data: { reading: ReadInvoice; companyTaxId: string | null; duplicate: { id: string; fullNumber: string } | null } }
  | { ok: false; error: string; alternative: { id: DocumentAiAlternative; label: string } | null }>;
export function attachPurchaseInvoiceFile(invoiceId: string, formData: FormData): Promise<ActionResult<null>>;
```

Decisiones:
- `FormData`: `file` y, opcional, `alternative`, que la pantalla manda solo después de que el usuario autoriza. La action nunca elige una alternativa por su cuenta: la ofrece en `alternative`.
- Qué se ofrece, siempre con clave de Claude configurada: `SCANNED_PDF` → `'anthropic'` ("Claude"); `REFUSED` → `'anthropic-backup'` ("Claude Opus 4.8"), salvo que el rechazo venga de ese mismo modelo. En los demás casos, `null`.
- Permiso `commercial.purchases:create` en ambas. `duplicate` se busca por CUIT del emisor, tipo y número dentro de la empresa activa.
- El adjunto se sube con `uploadFile` y `buildCommercialDocumentPath`, solo a una factura en borrador de la empresa activa. **No usar `uploadDocumentAttachment`**: confía en el `companyId` del cliente. Si falla la actualización en la base, borrar el archivo subido.

- [ ] **Step 1: Tests que fallan:** sin permiso no llama al lector; factura de otra empresa → `{ ok: false }` y `uploadFile` no se llama; `SCANNED_PDF` con y sin clave de Claude → `alternative.id` `'anthropic'` / `alternative` `null`; `REFUSED` → `alternative.id` `'anthropic-backup'` y el lector se llamó **una sola vez**; `REFUSED` leyendo con `'anthropic-backup'` → `alternative` `null`; duplicado existente devuelve su `id`; error inesperado devuelve el mensaje de `PROVIDER_ERROR`, no el original.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(purchases): acciones para leer y adjuntar la factura`.

### Task 8: Pantalla de carga desde archivo

**Files:**
- Create en `.../invoices/create/components/`: `_PurchaseInvoiceFromFile.tsx` (estados), `_FilePreview.tsx`, `_ReadingNotices.tsx`, `_CreateSupplierFromReading.tsx`; `src/shared/utils/downscale-image.ts`
- Modify: `CreatePurchaseInvoice.tsx`, `_PurchaseInvoiceForm.tsx`, `PurchaseInvoicesList.tsx`, `src/app/(core)/dashboard/commercial/purchases/new/page.tsx`

**Interfaces:**
- Consumes: Tareas 6 y 7; `createSupplier` de `suppliers/features/list/actions.server.ts`; `_FileDropzone`.
- Produces: `_PurchaseInvoiceForm` acepta `reading?: { review: ReviewField[]; printedTotal: number | null; file: File }`.

Decisiones:
- "Cargar desde archivo" enlaza a `/dashboard/commercial/purchases/new?origen=archivo` desde el listado y desde "Nueva factura". Visible solo con permiso de crear y `getDocumentAiConfig()` no nulo.
- Estados: elegir → leyendo (con "Cancelar", que descarta el resultado) → revisar, o error con "Reintentar", "Cargar a mano" y, si hay `alternative`, "Leer con {label}".
- "Leer con {label}" abre un `AlertDialog`: "¿Autorizás a leer este archivo con {label}? Se envía a Anthropic y tiene un costo adicional.", con "Autorizar y leer" y "Cancelar". La autorización vale para ese archivo y esa lectura; no se recuerda.
- Debajo del selector: "El archivo se envía a {Claude | MiniMax} para leerlo."
- Las fotos se achican en el navegador a 2.576 px de lado mayor, JPEG 0,9, solo para leer; se adjunta la original.
- Archivo a la izquierda y formulario a la derecha desde `lg`; en celular va arriba, plegable. El input acepta `image/jpeg,image/png,image/webp,application/pdf`, sin `capture`, para poder elegir cámara o galería.
- Los campos de `review` muestran "Revisá este dato" hasta que el usuario los toca.
- Duplicado: aviso con enlace a la factura existente. `ISSUED_BY_US`: "Esta factura la emitió tu empresa: corresponde a Ventas", con enlace a nueva factura de venta. `OTHER_RECIPIENT`: aviso, sin bloquear.
- "Crear proveedor" muestra razón social, CUIT y condición fiscal editables; requiere `commercial.suppliers:create`. Al crearlo queda seleccionado sin perder lo ya corregido.
- Total calculado junto al impreso. Diferencia mayor a $1: un `AlertDialog` pide confirmar antes de guardar.
- Guardar: `createPurchaseInvoice`, luego `attachPurchaseInvoiceFile`. Si falla solo el adjunto: aviso "La factura se guardó, pero no se pudo adjuntar el archivo. Podés subirlo desde el detalle." e ir al detalle; nunca volver a crear. El botón queda deshabilitado desde el primer clic hasta salir de la página.

- [ ] **Step 1:** Implementar pantalla y enlaces.
- [ ] **Step 2:** `npm run check-types`, `npm run lint`, `npm test` → PASS.
- [ ] **Step 3: Verificar en el navegador** con el lector simulado (sin gastar API): lectura completa; proveedor inexistente; total que no cierra; duplicado; PDF escaneado con MiniMax y archivo rechazado por Claude (en ambos, cancelar la autorización no envía nada); fallo del adjunto (una sola factura creada); doble clic en Guardar (una sola factura); ancho de celular. Capturas de escritorio y celular.
- [ ] **Step 4:** Commit `feat(purchases): cargar factura de compra desde archivo`.

### Task 9: Documentación y prueba real

**Files:**
- Modify: `src/modules/help/features/guide/components/_CommercialGuide.tsx` (Facturas de Compra), `docs/modules/commercial.md`, `docs/architecture/data-model.md`, `docs/architecture/project-structure.md`, `docs/infrastructure/setup.md` y `deployment.md` (variables)

- [ ] **Step 1:** Documentar uso, percepciones, variables y qué puede leer cada proveedor.
- [ ] **Step 2:** `npm test && npm run check-types && npm run lint && npm run build` → todo pasa.
- [ ] **Step 3: Prueba real (necesita al usuario):** con su clave y sus comprobantes, fuera del repositorio, comparar Opus 5.5, Sonnet 5.5 y MiniMax M4: campos correctos sobre totales, tiempo y costo por factura. Avisar el gasto estimado antes de correrla. Sin clave ni archivos, informar que quedó pendiente.
- [ ] **Step 4:** Commit `docs: carga de facturas de compra desde archivo`.
