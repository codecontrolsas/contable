# Configuración de la lectura con IA por empresa — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada empresa cargue desde la pantalla "Lectura con IA" su proveedor, modelo y claves, y que la lectura de facturas use esa configuración en lugar de variables de entorno.

**Architecture:** Las claves se guardan cifradas (AES-256-GCM, `ARCA_ENCRYPTION_KEY`) en una tabla nueva por empresa. `src/shared/lib/document-ai` deja de leer el entorno: una función pura resuelve la configuración desde lo guardado y una función de servidor la carga por `companyId`. La pantalla vive en `src/modules/companies/features/document-ai`; los botones de compras y ventas usan un componente compartido que se deshabilita sin configuración.

**Tech Stack:** Next.js 16 (App Router, server actions), Prisma 7, Zod 4, React Hook Form, shadcn/ui, vitest, `@anthropic-ai/sdk`.

**Spec:** `docs/superpowers/specs/2026-12-22-configuracion-ia-por-empresa-design.md`

## Global Constraints

- Rama `feat/ai-company-settings` (sale de `feat/ai-sales-invoices`). No push.
- Permiso de la pantalla: `company.general.users` — `view` para verla, `update` para guardar y probar.
- Ruta: `/dashboard/company/document-ai`. Sidebar: Empresa → Administración → "Lectura con IA".
- Modelos: Claude `claude-opus-5-5` (por defecto, "Claude Opus 5.5 (recomendado)"), `claude-sonnet-5-5` ("Claude Sonnet 5.5"), `claude-haiku-5-5` ("Claude Haiku 5.5"). MiniMax `MiniMax-M4` ("MiniMax-M4"). Respaldo `claude-opus-4-8`: no se elige, se ofrece como hoy.
- Cifrado: AES-256-GCM, formato `iv(12) + authTag(16) + datos`, clave `ARCA_ENCRYPTION_KEY` = 64 caracteres hex, leída al momento de usarla (no al cargar el módulo).
- Las claves nunca vuelven al navegador ni a un log; al cliente solo llegan los últimos 4 caracteres.
- Dejan de usarse `ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`, `DOCUMENT_AI_PROVIDER`, `DOCUMENT_AI_MODEL`. `ANTHROPIC_BASE_URL` se sigue respetando fuera de producción.
- Nunca se usa otro modelo o proveedor sin autorización del usuario en pantalla (regla vigente: `alternative` + diálogo).
- Reglas del proyecto: sin `any`, logger (nunca console), componentes cliente con prefijo `_` y < 200 líneas, módulos de `src/modules` no se importan entre sí (lo común va a `src/shared`), acciones con `ActionResult` / `toActionResult` / `UserFacingError`, textos en español rioplatense, actualizar `docs/` y la guía de usuario.
- Verificación de cada tarea: `npx vitest run` completo en verde; `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"` no sube de 189 y ninguno en archivos tocados; `npx eslint <archivos tocados>` sin problemas nuevos.
- Commits con línea final `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Clave pegada con espacios o salto de línea:** se guarda recortada y los últimos 4 son los de la clave real (Tarea 3).
2. **Proveedor activo sin clave** (elegir MiniMax sin cargar su clave, o "Quitar" la clave del proveedor activo): no se guarda; "Para usar {Claude|MiniMax} cargá su clave" (Tarea 3).
3. **`ARCA_ENCRYPTION_KEY` ausente o inválida:** la pantalla lo avisa y no deja guardar; los listados de compras y ventas no fallan, el botón queda deshabilitado (Tareas 1, 2 y 4).
4. **Clave guardada que no se puede descifrar** (cambió la clave maestra): se trata como sin configurar, la pantalla dice "La clave guardada no se puede leer: volvé a cargarla", nada falla (Tareas 2 y 3).
5. **Modelo guardado que no es del proveedor** (dato viejo): se usa el modelo por defecto del proveedor; guardar uno así se rechaza (Tareas 2 y 3).

---

### Task 1: Cifrado compartido de credenciales

**Files:**
- Create: `src/shared/lib/crypto/credentials.server.ts`, `src/shared/lib/crypto/credentials.server.test.ts`
- Modify: `src/modules/commercial/features/arca/features/credentials/actions.server.ts` (quitar `encrypt`/`decrypt` locales; hoy `decrypt` está exportado desde un archivo `'use server'`, o sea expuesto como server action), `src/modules/commercial/features/arca/services/wsaa.server.ts`

**Interfaces:**
- Produces: `isCredentialEncryptionReady(): boolean`; `encryptCredential(data: Buffer): Buffer`; `decryptCredential(data: Buffer): Buffer`; `CREDENTIAL_ENCRYPTION_MISSING = 'Falta configurar ARCA_ENCRYPTION_KEY en el servidor (64 caracteres hexadecimales).'`. Las dos funciones lanzan `Error(CREDENTIAL_ENCRYPTION_MISSING)` si la clave falta o no son 64 hex; `decryptCredential` lanza si los datos fueron alterados.

- [ ] **Step 1: Tests** (`vi.stubEnv('ARCA_ENCRYPTION_KEY', 'a'.repeat(64))`): ida y vuelta devuelve el mismo Buffer; dos cifrados del mismo dato difieren (iv aleatorio); alterar un byte hace fallar `decryptCredential`; con clave vacía o `'xyz'` `isCredentialEncryptionReady()` es false y las dos funciones lanzan `CREDENTIAL_ENCRYPTION_MISSING`; cifrado con una clave no se descifra con otra.
- [ ] **Step 2:** Correr `npx vitest run src/shared/lib/crypto` → FAIL (no existe).
- [ ] **Step 3:** Implementar con `import 'server-only'` y `crypto` (mismo algoritmo y formato que ARCA hoy, así lo ya cifrado sigue legible). ARCA importa de acá.
- [ ] **Step 4:** Vitest completo, tsc, eslint → OK.
- [ ] **Step 5:** Commit `refactor(shared): cifrado de credenciales compartido`.

### Task 2: Configuración guardada por empresa y lector que la usa

**Files:**
- Modify: `prisma/schema.prisma` (modelo y enum nuevos + relación en `Company`)
- Create: migración `prisma/migrations/<timestamp>_company_document_ai_settings/` con `source /tmp/claude-1000/s/095353962469/scratchpad/db-env.sh && npx prisma migrate dev --name company_document_ai_settings` (base `contable_ai`; nunca otra) y `npx prisma generate`
- Create: `src/shared/lib/document-ai/models.ts` (sin dependencias de servidor), `src/shared/lib/document-ai/company-config.server.ts`, `src/shared/lib/document-ai/connection.server.ts`, tests de cada uno
- Modify: `src/shared/lib/document-ai/config.server.ts` → reemplazar por `config.ts` puro (borrar la lectura del entorno y su test; nuevo test), `read-invoice.server.ts`, `index.ts`, `errors.ts` (`NOT_CONFIGURED`: "La lectura con IA no está configurada para esta empresa."), `src/modules/commercial/shared/document-reading/reading-input.server.ts`, `document-actions.server.ts` y sus tests

**Interfaces:**
- Prisma:
  ```prisma
  enum DocumentAiProvider { anthropic minimax  @@map("document_ai_provider") }
  model CompanyDocumentAiSettings {
    id, companyId (@unique, Cascade), provider DocumentAiProvider @default(anthropic), model String,
    anthropicKey Bytes?, anthropicKeyLast4 String?, minimaxKey Bytes?, minimaxKeyLast4 String?,
    updatedBy String?, createdAt, updatedAt   @@map("company_document_ai_settings")
  }
  ```
- `models.ts`: `DOCUMENT_AI_MODELS: Record<DocumentAiProviderName, readonly { id: string; label: string }[]>` con los valores de Global Constraints; `DEFAULT_DOCUMENT_AI_MODEL: Record<DocumentAiProviderName, string>`; `DOCUMENT_AI_PROVIDER_LABELS = { anthropic: 'Claude', minimax: 'MiniMax' }`; `isModelOfProvider(provider, model): boolean`.
- `config.ts`: `interface StoredDocumentAiSettings { provider: DocumentAiProviderName; model: string; anthropicKey: string | null; minimaxKey: string | null }` (claves ya descifradas); `resolveDocumentAiConfig(settings: StoredDocumentAiSettings | null, alternative?: DocumentAiAlternative): DocumentAiConfig | null`. Sin argumento: proveedor activo con su modelo (si el modelo no es del proveedor, el por defecto); null si falta su clave. `'anthropic'` → Claude `claude-opus-5-5` con `anthropicKey`; `'anthropic-backup'` → `claude-opus-4-8` con `anthropicKey`; null sin `anthropicKey`.
- `company-config.server.ts`: `loadDocumentAiSettings(companyId: string): Promise<StoredDocumentAiSettings | null>` — lee la fila, descifra con `decryptCredential`; una clave que no se puede descifrar (o sin `ARCA_ENCRYPTION_KEY`) queda en null y se registra `logger.warn` solo con `companyId` y el proveedor. `getCompanyDocumentAiConfig(companyId: string, alternative?: DocumentAiAlternative): Promise<DocumentAiConfig | null>` = `resolveDocumentAiConfig(await loadDocumentAiSettings(companyId), alternative)`.
- `connection.server.ts`: `testDocumentAiConnection(config: DocumentAiConfig): Promise<{ ok: true } | { ok: false; error: string }>`. Claude: `client.models.list({ limit: 1 })` (sin costo), con la misma regla de `baseURL` que `extract.server.ts` (exportá de ahí lo necesario en vez de copiarlo). MiniMax: `messages.create` con `max_tokens: 1` y el mismo cliente que `askMiniMax`. 401/403 → "La clave no es válida."; otro error → `DOCUMENT_AI_MESSAGES.PROVIDER_ERROR`. Nunca registra la clave.
- `readInvoice(file: Buffer, config: DocumentAiConfig): Promise<ReadInvoice>` (recibe la config resuelta; ya no la busca).
- `offerAlternative(code, alternative, resolve: (alternative?: DocumentAiAlternative) => DocumentAiConfig | null): OfferedAlternative | null` — misma lógica que hoy usando `resolve` en lugar de `getDocumentAiConfig`.
- `readDocumentFile`: carga `loadDocumentAiSettings(companyId)` una vez (después de los chequeos de empresa/usuario), resuelve con `resolveDocumentAiConfig`; sin config devuelve `{ ok: false, error: DOCUMENT_AI_MESSAGES.NOT_CONFIGURED, alternative: null }` sin llamar al lector.
- `index.ts` exporta `resolveDocumentAiConfig`, `loadDocumentAiSettings`, `getCompanyDocumentAiConfig`, `testDocumentAiConnection`, `StoredDocumentAiSettings`; deja de exportar `getDocumentAiConfig`.

- [ ] **Step 1: Tests de `config.ts`** (los mismos casos que el test viejo, ahora con `StoredDocumentAiSettings`): por defecto Claude `claude-opus-5-5`; MiniMax sin `minimaxKey` → null pero `'anthropic'` y `'anthropic-backup'` resuelven con `anthropicKey`; el modelo elegido no aplica a las alternativas; modelo que no es del proveedor → el por defecto; `settings` null → null.
- [ ] **Step 2: Tests de `company-config.server.ts`** (mock de prisma y del cifrado): sin fila → null; fila de la empresa pedida (`where: { companyId }`); clave que no descifra → esa clave null y `logger.warn` sin la clave; `getCompanyDocumentAiConfig` combina ambas.
- [ ] **Step 3: Tests de `connection.server.ts`** (mock del SDK): Claude ok; Claude 401 → "La clave no es válida."; MiniMax pide `max_tokens: 1`; error de red → mensaje de `PROVIDER_ERROR`.
- [ ] **Step 4:** Ajustar los tests de `reading-input`/`document-actions` y `read-invoice`: sin configuración no se llama al lector; `offerAlternative` con MiniMax activo ofrece Claude solo si hay `anthropicKey`.
- [ ] **Step 5:** Correr → FAIL. Implementar. Por ahora, para que compile, los cuatro lugares que usan `getDocumentAiConfig()` (listas y altas de compras y ventas) pasan a `await getCompanyDocumentAiConfig(companyId)` con `getActiveCompanyId()`; la Tarea 4 cambia cómo se muestran.
- [ ] **Step 6:** Vitest, tsc, eslint → OK. `rg "ANTHROPIC_API_KEY|MINIMAX_API_KEY|DOCUMENT_AI_PROVIDER|DOCUMENT_AI_MODEL" src` sin resultados.
- [ ] **Step 7:** Commit `feat(document-ai): configuración por empresa guardada en la base`.

### Task 3: Pantalla "Lectura con IA"

**Files:**
- Create: `src/modules/companies/features/document-ai/` (`index.ts`, `DocumentAiSettings.tsx` server, `actions.server.ts`, `actions.server.test.ts`, `validators.ts`, `components/_DocumentAiSettingsForm.tsx`, `components/_ApiKeyField.tsx`), `src/app/(core)/dashboard/company/document-ai/page.tsx` (`metadata.title = 'Lectura con IA'`)
- Modify: `src/shared/components/layout/_AppSidebar.tsx` (Empresa → Administración, después de "Módulos": `{ title: 'Lectura con IA', href: '/dashboard/company/document-ai', module: 'company.general.users' }`)

**Interfaces:**
- Consumes: Tarea 1 (`encryptCredential`, `isCredentialEncryptionReady`, `CREDENTIAL_ENCRYPTION_MISSING`); Tarea 2 (`DOCUMENT_AI_MODELS`, `isModelOfProvider`, `loadDocumentAiSettings`, `resolveDocumentAiConfig`, `testDocumentAiConnection`, `DOCUMENT_AI_PROVIDER_LABELS`).
- `validators.ts`: `documentAiSettingsSchema` = `{ provider: 'anthropic' | 'minimax'; model: string; anthropicKey?: string; minimaxKey?: string; clearAnthropicKey?: boolean; clearMinimaxKey?: boolean }`; claves recortadas, si vienen: mínimo 20 caracteres ("La clave parece incompleta"); `model` debe cumplir `isModelOfProvider` ("Elegí un modelo de la lista").
- `getDocumentAiSettings(): Promise<DocumentAiSettingsView>` (`view`): `{ provider; model; anthropicKeyLast4: string | null; minimaxKeyLast4: string | null; anthropicKeyUnreadable: boolean; minimaxKeyUnreadable: boolean; encryptionReady: boolean }`. Sin fila: Claude, `claude-opus-5-5`, sin claves. `*Unreadable` = hay clave guardada pero `loadDocumentAiSettings` la devolvió null.
- `saveDocumentAiSettings(input: unknown): Promise<ActionResult<null>>` (`update`): sin cifrado → `UserFacingError(CREDENTIAL_ENCRYPTION_MISSING)`. Clave nueva → cifrada + `*KeyLast4`; `clear*` → null en las dos columnas. Si tras aplicar el cambio el proveedor activo queda sin clave legible: "Para usar {Claude|MiniMax} cargá su clave". `upsert` por `companyId` de `getActiveCompanyId()`, `updatedBy` = usuario. Log: `companyId`, `provider`, `model`, qué claves cambiaron (booleanos). Revalida la pantalla y los listados de compras y ventas.
- `testDocumentAiSettings(input: unknown): Promise<ActionResult<null>>` (`update`): mismo esquema; prueba el proveedor elegido con la clave escrita o, si no se escribió, la guardada. Sin clave: "Cargá la clave de {proveedor} para probarla". Error → `UserFacingError` con el mensaje de `testDocumentAiConnection`.
- UI: proveedor (radio), modelo (select filtrado por proveedor; al cambiar proveedor pasa al por defecto), una `_ApiKeyField` por proveedor: con clave "•••• {last4}" + "Cambiar" + "Quitar"; sin clave un input `type="password"` + "Cargar"; con `*Unreadable` el aviso "La clave guardada no se puede leer: volvé a cargarla". "Probar conexión" y "Guardar" (deshabilitados sin `update` vía `usePermissions`). Aviso fijo: "Los archivos que subas se envían a {proveedor} para leerlos." Sin `encryptionReady`: alerta con `CREDENTIAL_ENCRYPTION_MISSING` y guardar deshabilitado. "Quitar" pide confirmación con AlertDialog.

- [ ] **Step 1: Tests de acciones** (mock de prisma, permisos, cifrado y conexión): guarda la clave cifrada y `anthropicKeyLast4` de la clave **recortada** (`'  sk-ant-xxxxxxxxxxxxxxxx4f2a\n'` → `'4f2a'`); nunca devuelve ni registra la clave; MiniMax sin clave → "Para usar MiniMax cargá su clave"; quitar la clave del proveedor activo → mismo error; modelo de otro proveedor → "Elegí un modelo de la lista"; sin cifrado → `CREDENTIAL_ENCRYPTION_MISSING`; `upsert` con el `companyId` activo; `getDocumentAiSettings` sin fila → valores por defecto; clave que no descifra → `anthropicKeyUnreadable: true`; `testDocumentAiSettings` usa la clave escrita si la hay y si no la guardada.
- [ ] **Step 2:** Correr → FAIL. Implementar actions, página, formulario y sidebar.
- [ ] **Step 3:** Vitest, tsc, eslint → OK.
- [ ] **Step 4:** Commit `feat(companies): pantalla de lectura con IA por empresa`.

### Task 4: Botones deshabilitados sin configuración y documentación

**Files:**
- Create: `src/modules/commercial/shared/components/document-reading/DocumentFromFileButton.tsx` (server)
- Modify: `src/modules/commercial/features/sales/features/invoices/list/InvoicesList.tsx`, `.../sales/features/invoices/create/CreateInvoice.tsx`, `.../purchases/features/invoices/list/PurchaseInvoicesList.tsx`, `.../purchases/features/invoices/create/CreatePurchaseInvoice.tsx`
- Docs: `docs/infrastructure/setup.md` (sacar las variables de IA; "se configura en Empresa → Lectura con IA; requiere `ARCA_ENCRYPTION_KEY`", con `openssl rand -hex 32`), `docs/modules/commercial.md`, módulo de empresas en `docs/modules/` (el que documente `companies`), `docs/architecture/project-structure.md` (`src/shared/lib/crypto`), `docs/architecture/data-model.md` (modelo nuevo), plan/spec de la parte 1 si mencionan las variables como vigentes (nota "reemplazado el 2026-12-22"), guía de usuario: sección "Lectura con IA" en la guía de empresa/administración y, en las de compras y ventas, que sin configuración el botón aparece deshabilitado.

**Interfaces:**
- `DocumentFromFileButton({ href, configured }: { href: string; configured: boolean })`: con `configured` el botón-enlace actual ("Cargar desde archivo", ícono `FileUp`). Sin `configured`: el mismo botón `disabled` y debajo, con `PermissionGuard module="company.general.users" action="update"`, el enlace "Configurá la lectura con IA" a `/dashboard/company/document-ai`; como `fallback`, el texto "Pedile a un administrador que configure la lectura con IA."
- Listas y altas: `configured = !!(await getCompanyDocumentAiConfig(companyId))`. En las altas con `?origen=archivo` sin configuración se muestra el formulario normal (como hoy). El botón sigue dentro del `PermissionGuard` de `create` del módulo.

- [ ] **Step 1:** Implementar el componente y usarlo en los cuatro lugares (sin otros cambios de comportamiento).
- [ ] **Step 2:** Docs y guía.
- [ ] **Step 3:** Vitest, tsc, eslint → OK.
- [ ] **Step 4:** Commit `feat(commercial): cargar desde archivo deshabilitado sin configuración de IA` (y `docs: ...` aparte si conviene).
