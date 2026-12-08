# Documentos y cotizaciones en la ficha del cliente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adjuntar PDFs a los presupuestos, una carpeta de documentos por cliente y dos pestañas nuevas (Cotizaciones, Documentos) en la ficha del cliente.

**Architecture:** Dos tablas de adjuntos (`QuoteAttachment`, `ContractorAttachment`) con el patrón de `ExpenseAttachment`. Server actions por feature reciben `FormData`, validan con un helper compartido y suben al storage S3 existente. Un componente cliente compartido (`_AttachmentsCard`) lista/sube/borra, parametrizado con las acciones.

**Tech Stack:** Next.js 16 server actions, Prisma 7, shadcn/ui, `_FileDropzone`, `@/shared/lib/storage`, vitest, moment.

**Spec:** `docs/superpowers/specs/2026-12-08-documentos-y-cotizaciones-cliente-design.md`

## Global Constraints

- Presupuestos: solo `application/pdf`, máx. 10 MB (`10 * 1024 * 1024`).
- Documentos de cliente: `application/pdf`, `image/jpeg`, `image/png`, máx. 10 MB.
- El archivo viaja en `FormData` (campo `file`), nunca como `number[]`.
- Permisos: presupuestos `commercial.quotes` (subir/borrar `update`, ver `view`); clientes `commercial.clients` (subir `update`, ver `view`, borrar `delete`).
- Storage: `{slug empresa}/comercial/presupuestos/{slug número}` y `{slug empresa}/comercial/clientes/{slug nombre cliente}/documentos`.
- Reglas del repo: `logger` (no `console`), moment, prefijo `_` en client components, `AlertDialog` para confirmar, sin `:any`, componentes < 200 líneas, `select` en queries, `getActiveCompanyId()`.

## Review Focus

- Archivo `.pdf` renombrado pero con MIME vacío (algunos navegadores en Linux): validar también por extensión `.pdf` cuando `type === ''`. → test en Task 2.
- Adjunto de otra empresa: subir/borrar/URL con un id ajeno debe fallar con "no encontrado". → verificación `companyId` en Tasks 3 y 4.
- Borrar un presupuesto en borrador con adjuntos: los archivos del storage se borran; si el storage falla se loguea `warn` y el borrado sigue. → Task 3.
- Nombres con acentos/espacios ("Constancia inscripción.pdf"): se muestra el nombre original; el key usa `sanitizeFilename`. → Task 2 test sobre nombre mostrado.
- Presupuesto de un lead (sin `contractorId`): sigue pudiendo tener adjuntos; no aparece en ninguna pestaña de cliente hasta convertirse. → Task 5 query filtra por `contractorId`.

---

### Task 1: Modelos Prisma y migración

**Files:**
- Modify: `prisma/schema.prisma` (agregar modelos; relaciones inversas en `Quote`, `Contractor`, `Company`)
- Create: `prisma/migrations/20261208120000_quote_and_contractor_attachments/migration.sql`

**Interfaces:**
- Produces: `prisma.quoteAttachment`, `prisma.contractorAttachment`.

- [ ] **Step 1:** Agregar modelos:
  - `QuoteAttachment { id uuid, quoteId uuid FK→Quote onDelete Cascade, fileName, fileKey, fileSize Int?, mimeType String?, uploadedBy String, createdAt }`, `@@index([quoteId])`, `@@map("quote_attachments")`, columnas snake_case con `@map`.
  - `ContractorAttachment` igual con `contractorId` (FK→Contractor cascade) y `companyId` (FK→Company cascade), `@@index([contractorId])`, `@@map("contractor_attachments")`.
  - Relaciones inversas: `Quote.attachments`, `Contractor.attachments`, `Company.contractorAttachments`.
- [ ] **Step 2:** Generar el SQL: `git show HEAD:prisma/schema.prisma > /tmp/old.prisma && npx prisma migrate diff --from-schema /tmp/old.prisma --to-schema prisma/schema.prisma --script > prisma/migrations/20261208120000_quote_and_contractor_attachments/migration.sql`. Expected: solo `CREATE TABLE` x2, índices y FKs.
- [ ] **Step 3:** `npm run db:generate`. Expected: sin errores.
- [ ] **Step 4:** Commit `feat(db): tablas de adjuntos de presupuestos y clientes`.

### Task 2: Validación de archivos compartida

**Files:**
- Create: `src/shared/utils/attachments.ts`
- Test: `src/shared/utils/attachments.test.ts`

**Interfaces:**
- Produces:
  - `export const ATTACHMENT_MAX_SIZE = 10 * 1024 * 1024`
  - `export const ATTACHMENT_TYPES = { pdf: ['application/pdf'], document: ['application/pdf', 'image/jpeg', 'image/png'] } as const`
  - `export type AttachmentKind = keyof typeof ATTACHMENT_TYPES`
  - `export function validateAttachmentFile(file: { name: string; type: string; size: number }, kind: AttachmentKind): string | null` — devuelve mensaje en español o `null`.
  - `export interface AttachmentItem { id: string; fileName: string; fileSize: number | null; uploadedByName: string | null; createdAt: Date }`

- [ ] **Step 1: Tests**
  - PDF 1 MB con kind `pdf` → `null`.
  - JPG con kind `pdf` → `'Solo se permiten archivos PDF'`.
  - JPG con kind `document` → `null`.
  - 11 MB → `'El archivo supera el máximo de 10 MB'`.
  - `{ name: 'Propuesta.PDF', type: '' }` con kind `pdf` → `null` (fallback por extensión).
  - Archivo vacío (size 0) → `'El archivo está vacío'`.
  - Kind `document` con `.docx` → `'Solo se permiten archivos PDF, JPG o PNG'`.
- [ ] **Step 2:** `npx vitest run src/shared/utils/attachments.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar. Fallback MIME vacío: deducir por extensión (`.pdf`, `.jpg`, `.jpeg`, `.png`).
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(shared): validación de adjuntos`.

### Task 3: Adjuntos de presupuesto (acciones + UI compartida + detalle)

**Files:**
- Create: `src/modules/commercial/features/quotes/detail/attachment-actions.server.ts`
- Create: `src/shared/components/common/_AttachmentsCard.tsx`
- Modify: `src/modules/commercial/features/quotes/list/actions.server.ts` (`getQuoteById` incluye adjuntos; `deleteQuote` borra archivos)
- Modify: `src/modules/commercial/features/quotes/detail/QuoteDetail.tsx` (renderizar la tarjeta)

**Interfaces:**
- Consumes: `validateAttachmentFile`, `AttachmentItem`, `ATTACHMENT_TYPES` (Task 2).
- Produces:
  - `uploadQuoteAttachment(formData: FormData): Promise<{ id: string }>` — campos `quoteId`, `file`.
  - `deleteQuoteAttachment(attachmentId: string): Promise<void>`
  - `getQuoteAttachmentUrl(attachmentId: string): Promise<string>` — presigned URL.
  - `getQuoteById(id)` devuelve además `attachments: AttachmentItem[]` (orden `createdAt desc`; `uploadedByName` resuelto con `prisma.user.findMany({ where: { id: { in } }, select: { id, name } })`).
  - `_AttachmentsCard` props: `{ title: string; description?: string; attachments: AttachmentItem[]; kind: AttachmentKind; canUpload: boolean; canDelete: boolean; onUpload: (file: File) => Promise<void>; onDelete: (id: string) => Promise<void>; getUrl: (id: string) => Promise<string>; emptyText: string }`.

- [ ] **Step 1:** Acciones. Cada una: `checkPermission('commercial.quotes', …)`, `getActiveCompanyId()`, verifica `quote.companyId` (o `attachment.quote.companyId`), `getCurrentUserId()` para `uploadedBy`. Upload: `validateAttachmentFile` del lado servidor también, `uploadFile(Buffer.from(await file.arrayBuffer()), file.name, { folder })`, guardar `mimeType` y `fileSize`. Delete: borra storage con `try/catch → logger.warn`, luego el registro. `revalidatePath('/dashboard/company/commercial/quotes/' + quoteId)`.
- [ ] **Step 2:** `deleteQuote`: antes de borrar, leer `attachments.fileKey` y borrar cada archivo (`warn` si falla).
- [ ] **Step 3:** `_AttachmentsCard`: `_FileDropzone` con `allowedTypes=ATTACHMENT_TYPES[kind]` y `maxSize=ATTACHMENT_MAX_SIZE`; al elegir archivo llama `onUpload`, toast, `router.refresh()`. Lista: nombre, `moment(createdAt).format('DD/MM/YYYY HH:mm')`, tamaño (KB/MB), quién; botón "Ver" (abre URL en pestaña nueva) y "Eliminar" con `AlertDialog`. Mobile: filas apiladas. El componente arma el `FormData` en el wrapper del módulo, no acá (recibe `File`).
- [ ] **Step 4:** `QuoteDetail`: tarjeta "Documentos adjuntos" bajo las líneas, `kind="pdf"`, `canUpload/canDelete` por `hasPermission('commercial.quotes','update')` en un wrapper cliente `_QuoteAttachments.tsx` (en `quotes/detail/components/`) que conecta las acciones.
- [ ] **Step 5:** `npm run check-types` y `npx eslint` sobre los archivos tocados → sin errores nuevos.
- [ ] **Step 6:** Commit `feat(quotes): adjuntar PDFs a presupuestos`.

### Task 4: Documentos del cliente

**Files:**
- Create: `src/modules/commercial/features/clients/detail/attachment-actions.server.ts`
- Create: `src/modules/commercial/features/clients/detail/components/_DocumentsTab.tsx`

**Interfaces:**
- Consumes: `_AttachmentsCard`, `AttachmentItem` (Tasks 2–3).
- Produces:
  - `getClientAttachments(clientId: string): Promise<AttachmentItem[]>`
  - `uploadClientAttachment(formData: FormData): Promise<{ id: string }>` — campos `clientId`, `file`.
  - `deleteClientAttachment(attachmentId: string): Promise<void>`
  - `getClientAttachmentUrl(attachmentId: string): Promise<string>`

- [ ] **Step 1:** Acciones como en Task 3 con `commercial.clients` (upload `update`, delete `delete`, get/url `view`), filtrando por `companyId` de la fila. `kind='document'`.
- [ ] **Step 2:** `_DocumentsTab`: `_AttachmentsCard` con título "Documentos del cliente", texto vacío "Todavía no hay documentos. Subí la constancia de inscripción u otros papeles del cliente."
- [ ] **Step 3:** check-types + eslint → sin errores nuevos.
- [ ] **Step 4:** Commit (junto con Task 5 si se prefiere un solo commit de UI).

### Task 5: Pestañas Cotizaciones y Documentos en la ficha del cliente

**Files:**
- Modify: `src/modules/commercial/features/clients/detail/actions.server.ts` (agregar `getClientQuotes`)
- Create: `src/modules/commercial/features/clients/detail/components/_QuotesTab.tsx`
- Modify: `.../clients/detail/components/_ClientDetailTabs.tsx` (tipo `ClientDetailTab` + `'quotes' | 'documents'`, `grid-cols-7`, íconos `FileText` / `FolderOpen`, etiquetas "Cotizaciones" / "Documentos")
- Modify: `.../clients/detail/ClientDetail.tsx` (validTabs, fetch, `UrlTabsContent`)
- Modify: `src/modules/commercial/features/quotes/create/CreateQuote.tsx`, `src/app/(core)/dashboard/company/commercial/quotes/new/page.tsx` (query `?customerId=`)
- Modify: `src/modules/commercial/features/quotes/create/components/_QuoteForm.tsx` (prop `defaultCustomerId?: string` → `customerId` default)

**Interfaces:**
- Produces: `getClientQuotes(clientId: string): Promise<Array<{ id: string; number: string; issueDate: Date; expirationDate: Date | null; status: QuoteStatus; currency: Currency; total: number; attachmentsCount: number; lastAttachmentId: string | null }>>` — `checkPermission('commercial.quotes','view')`, `where: { companyId, contractorId: clientId }`, orden `issueDate desc`, `total` → `Number()`.

- [ ] **Step 1:** `getClientQuotes` + `_QuotesTab`: tabla (número con link a `/dashboard/company/commercial/quotes/{id}`, fecha, vencimiento, badge de estado con `QUOTE_STATUS_LABELS`, moneda + total formateado, ícono "Ver PDF" si `lastAttachmentId` usando `getQuoteAttachmentUrl`), botón "Nuevo presupuesto" → `/dashboard/company/commercial/quotes/new?customerId={clientId}` visible con `hasPermission('commercial.quotes','create')`. Vacío: "Este cliente no tiene presupuestos."
- [ ] **Step 2:** Pestañas en `_ClientDetailTabs` y `ClientDetail` (cargar `getClientQuotes` y `getClientAttachments` en el `Promise.all` existente). Si el usuario no tiene `commercial.quotes` `view`, la pestaña muestra el vacío (capturar el error de permiso → lista vacía).
- [ ] **Step 3:** `?customerId=` en alta de presupuesto: page lee `searchParams`, `CreateQuote({ customerId })` → `QuoteForm defaultCustomerId`, solo si el id está en `customers`.
- [ ] **Step 4:** check-types + eslint → sin errores nuevos; `npm test` → todo PASS.
- [ ] **Step 5:** Commit `feat(clients): pestañas de cotizaciones y documentos`.

### Task 6: Documentación

**Files:**
- Modify: guía de usuario de clientes/presupuestos en `src/modules/help/features/guide/components/` (el `_*Guide.tsx` comercial que documenta Clientes y Presupuestos)
- Modify: `docs/modules/commercial.md`, `docs/architecture/data-model.md`, `docs/architecture/project-structure.md` (`_AttachmentsCard`, `shared/utils/attachments.ts`)

- [ ] **Step 1:** Guía: cómo adjuntar el PDF al presupuesto, pestañas Cotizaciones y Documentos, tipos y tamaño permitidos.
- [ ] **Step 2:** Docs técnicas: modelos, acciones, permisos, rutas de storage.
- [ ] **Step 3:** Commit `docs: adjuntos de presupuestos y documentos de clientes`.
