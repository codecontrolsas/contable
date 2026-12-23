# Grok y DeepSeek en la lectura con IA — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que cada empresa pueda elegir Grok (xAI) o DeepSeek, además de Claude y MiniMax, para leer facturas y resúmenes.

**Architecture:** el código de `src/shared/lib/document-ai/` pasa de "Claude o MiniMax" a un mapa por proveedor. DeepSeek reutiliza el camino compatible con Anthropic de MiniMax; Grok usa la Responses API con el SDK `openai`. La configuración por empresa (`src/modules/companies/features/document-ai/`) itera sobre la lista de proveedores.

**Tech Stack:** Next.js 16, Prisma 7, Zod 4, @anthropic-ai/sdk 1.23, openai (nueva), vitest.

**Spec:** docs/superpowers/specs/2026-12-23-grok-y-deepseek-design.md

## Global Constraints
- Valores de enum Prisma `DocumentAiProvider`: `anthropic`, `minimax`, `xai`, `deepseek` (en ese orden).
- Etiquetas: anthropic 'Claude', minimax 'MiniMax', xai 'Grok (xAI)', deepseek 'DeepSeek'.
- Modelos: xai `[{ id: 'grok-4.7', label: 'Grok 4.7 (recomendado)' }, { id: 'grok-4.3', label: 'Grok 4.3 (más económico)' }]`, por defecto `grok-4.7`; deepseek `[{ id: 'deepseek-flash', label: 'DeepSeek Flash (recomendado)' }, { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro (no lee fotos)' }]`, por defecto `deepseek-flash`.
- URLs: DeepSeek `https://api.deepseek.com/anthropic`; xAI `https://api.grok.com/v1`. Fijas (no salen del entorno).
- Las claves nunca se registran ni vuelven al cliente (solo últimos 4). El texto de los errores del proveedor nunca se registra.
- Nunca se cambia de proveedor/modelo sin autorización del usuario; las alternativas siguen siendo solo Claude.
- Sin `any`, logger (no console), componentes cliente con prefijo `_` y < 200 líneas, textos en español rioplatense.
- Sin llamadas a APIs reales en tests (fetch simulado, como `extract.server.test.ts`).
- tsc: la cuenta de `npx tsc --noEmit -p . --incremental false 2>&1 | grep -c 'error TS'` no sube respecto de la base (185).

## Review Focus
1. Una clave de Anthropic/OpenAI del entorno (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_ORG_ID`, `OPENAI_PROJECT_ID`) nunca viaja a DeepSeek ni a xAI, ni desvía la URL (test por proveedor, como el de MiniMax).
2. Foto con `deepseek-v4-pro`: error propio antes de llamar a la API (test).
3. Respuesta de Grok cortada (`status: 'incomplete'`, `max_output_tokens`) → TOO_LONG; con contenido `refusal` → REFUSED; JSON que no valida → reintento y NOT_READABLE (tests).
4. Empresa existente con MiniMax o Claude: al guardar/leer después de la migración todo sigue igual (tests de config y acciones).
5. Pedido a xAI con `store: false` y sin PDF en base64 (texto extraído) (test sobre el cuerpo enviado).

---

### Task 1: Proveedores nuevos en datos y núcleo (sin llamadas nuevas)

**Files:**
- Create: `prisma/migrations/20261223120000_document_ai_xai_deepseek/migration.sql`
- Modify: `prisma/schema.prisma` (enum + 4 columnas: `xaiKey Bytes? @map("xai_key")`, `xaiKeyLast4 String? @map("xai_key_last4")`, `deepseekKey Bytes? @map("deepseek_key")`, `deepseekKeyLast4 String? @map("deepseek_key_last4")`)
- Modify: `src/shared/lib/document-ai/{models.ts,config.ts,company-config.server.ts,types.ts}` y sus tests
- Modify: `src/shared/lib/document-ai/prepare-file.server.ts`, `prepare-statement-page.server.ts` (+ tests), `errors.ts`, `src/modules/commercial/shared/document-reading/reading-input.server.ts`

**Interfaces (Produces):**
- `DOCUMENT_AI_PROVIDERS: readonly DocumentAiProviderName[]` = `['anthropic','minimax','xai','deepseek']` en `models.ts` (sin dependencias de servidor).
- `StoredDocumentAiSettings = { provider; model; keys: Record<DocumentAiProviderName, string | null> }`.
- `DocumentAiSettingsWithMeta = { settings; keyLast4: Record<P, string | null>; keyStored: Record<P, boolean> }`.
- `DOCUMENT_AI_KEY_COLUMNS: Record<P, { key: 'anthropicKey' | 'minimaxKey' | 'xaiKey' | 'deepseekKey'; last4: '…Last4' }>` exportado desde `company-config.server.ts` (lo usa Task 2).
- `modelReadsImages(provider, model): boolean` en `models.ts` (false solo para deepseek/deepseek-v4-pro).
- `prepareFile(file: Buffer, config: Pick<DocumentAiConfig, 'provider' | 'model'>)`: PDF → base64 solo para `anthropic`; texto extraído para el resto (SCANNED_PDF igual que hoy). Foto con un modelo que no lee imágenes → `DocumentAiError('MODEL_NO_IMAGES')`.
- Nuevo código `MODEL_NO_IMAGES`: 'El modelo elegido no lee fotos. Subí el PDF del comprobante o elegí otro modelo en Empresa → Lectura con IA.'
- `offerAlternative`: para `MODEL_NO_IMAGES` ofrece `'anthropic'` (como SCANNED_PDF).
- `prepareStatementPage`: la condición `provider !== 'minimax'` pasa a "proveedor que recibe texto" (todo menos anthropic).

- [ ] Tests primero: config resuelve la clave de cada uno de los 4 proveedores; modelo inválido → por defecto del proveedor; prepareFile manda texto a xai/deepseek/minimax y PDF a anthropic; foto + deepseek-v4-pro → MODEL_NO_IMAGES; foto + deepseek-flash → imagen; offerAlternative con MODEL_NO_IMAGES.
- [ ] Migración: `ALTER TYPE document_ai_provider ADD VALUE 'xai'; … 'deepseek';` + `ALTER TABLE company_document_ai_settings ADD COLUMN …` (4). Aplicar en la base `contable_ai` (`source /tmp/claude-1000/s/095353962469/scratchpad/db-env.sh && npx prisma migrate deploy`), `npm run db:generate`.
- [ ] Implementar; los llamadores de `prepareFile` pasan la config. `extract.server.ts` todavía no conoce xai/deepseek: que `askMiniMax` siga siendo el camino de todo lo que no es anthropic hasta Task 3 NO vale — dejá un `throw new DocumentAiError('PROVIDER_ERROR')` explícito para xai/deepseek en `attempt` hasta Tasks 3 y 4, con test.
- [ ] vitest de `src/shared/lib/document-ai` y `src/modules/commercial` en verde; tsc ≤ 185. Commit.

### Task 2: Pantalla de configuración con los 4 proveedores

**Files:** `src/modules/companies/features/document-ai/{validators.ts,actions.server.ts,actions.server.test.ts,components/_DocumentAiSettingsForm.tsx}`

**Interfaces:**
- Consumes: `DOCUMENT_AI_PROVIDERS`, `DOCUMENT_AI_KEY_COLUMNS`, `loadDocumentAiSettingsWithMeta` (Task 1).
- Payload: `{ provider, model, keys: Partial<Record<P, string>>, clearKeys: Partial<Record<P, boolean>> }` (keyField igual que hoy por clave).
- `DocumentAiSettingsView = { provider; model; keys: Record<P, { last4: string | null; unreadable: boolean }>; encryptionReady }`.
- save/test iteran `DOCUMENT_AI_PROVIDERS`; el log de guardado dice `keysChanged: P[]`.
- Formulario: radio con los 4 (con `flex-wrap`), un `_ApiKeyField` por proveedor, sin pasar 200 líneas.

- [ ] Tests: guardar con proveedor xai sin clave → "Para usar Grok (xAI) cargá su clave"; guardar clave deepseek cifra y guarda últimos 4 en `deepseekKey`/`deepseekKeyLast4`; quitar clave xai; probar conexión usa la clave guardada del proveedor elegido; los tests actuales de anthropic/minimax adaptados al nuevo payload.
- [ ] Implementar, vitest + tsc + eslint, commit.

### Task 3: DeepSeek

**Files:** `src/shared/lib/document-ai/{extract.server.ts,extract.server.test.ts,connection.server.ts,connection.server.test.ts}`

**Interfaces:**
- `createDeepSeekClient(apiKey: string): Anthropic` — como `createMiniMaxClient` (Bearer, `apiKey: null`, `'X-Api-Key': null`), `baseURL` DeepSeek.
- `askMiniMax` se generaliza a `askWithTool(client, args, signal)` para minimax y deepseek (misma herramienta, `tool_choice: auto`, `fillMissing`). Sin `thinking` ni `output_config`.
- Conexión: pedido de 1 token como MiniMax; 401/403 → 'La clave no es válida.'.
- El 402 de DeepSeek ("Insufficient Balance") ya cae en ACCOUNT_LIMIT por `classifyError`: test.

- [ ] Tests: URL y auth del pedido (Bearer con la clave de la empresa, sin `x-api-key` del entorno, ruta `/anthropic/v1/messages`), extrae con la herramienta, 402 → ACCOUNT_LIMIT, conexión OK/401.
- [ ] Implementar, quitar el throw provisorio de Task 1 para deepseek, vitest + tsc, commit.

### Task 4: Grok (Responses API con `openai`)

**Files:** `package.json`/`package-lock.json` (`npm install openai`), `src/shared/lib/document-ai/{extract.server.ts,extract.server.test.ts,connection.server.ts,connection.server.test.ts}` (si `extract.server.ts` pasa de ~350 líneas, mover Grok a `extract-xai.server.ts`).

**Interfaces:**
- `createXaiClient(apiKey: string): OpenAI` — `baseURL` fija, `organization: null`, `project: null`, `timeout` y `maxRetries` como CLIENT_OPTIONS, `logLevel: 'off'`.
- Pedido: `client.responses.create({ model, instructions, input: [{ role: 'user', content }], text: { format: { type: 'json_schema', name: 'datos', schema: zodOutputFormat(schema).schema, strict: true } }, max_output_tokens: maxTokens, store: false }, { signal })`. `content`: imagen → `{ type: 'input_image', image_url: 'data:<mediaType>;base64,<b64>', detail: 'high' }`; texto → `{ type: 'input_text', text: '<documento>…</documento>' }`; siempre seguido del `requestText` como `input_text`.
- Resultado: `status === 'incomplete'` → TOO_LONG; algún contenido `type: 'refusal'` → REFUSED; si no, `JSON.parse(output_text)` + `fillMissing` + `safeParse` (null si no valida → reintento existente).
- Errores: `OpenAI.APIError` con status 400 → FILE_NOT_ACCEPTED (reason INVALID_REQUEST); el resto PROVIDER_ERROR; log con `status`, `requestId`, `errorType`; corte por tiempo como hoy (DeadlineExceeded). Log de éxito con tokens de `usage.input_tokens/output_tokens`.
- Conexión: `client.models.retrieve(model)`; 401/403 → clave inválida; 404 → 'Tu cuenta no tiene acceso al modelo elegido.'.

- [ ] Tests (fetch simulado): cuerpo enviado (modelo, `store: false`, `text.format` strict, imagen como data URL, PDF como texto), `Authorization: Bearer <clave de la empresa>` y URL `https://api.grok.com/v1/responses` aunque haya `OPENAI_*` en el entorno; incomplete → TOO_LONG; refusal → REFUSED; JSON inválido dos veces → NOT_READABLE; 400 → FILE_NOT_ACCEPTED sin el mensaje en el log; conexión OK/401/404.
- [ ] Implementar, quitar el throw provisorio de xai, vitest + tsc + eslint, commit.

### Task 5: Documentación y guía
- Modify: `docs/infrastructure/setup.md` (sección Lectura con IA: 4 proveedores, URLs, qué recibe cada uno, store:false), `docs/architecture/data-model.md` (columnas/enum), `docs/modules/company.md` si describe proveedores, `src/modules/help/features/guide/components/_CompanyGuide.tsx` (Claude, MiniMax, Grok o DeepSeek; DeepSeek V4 Pro no lee fotos; Grok y DeepSeek reciben el texto del PDF), y las guías de compra/venta/resumen si nombran proveedores.
- [ ] Commit.
