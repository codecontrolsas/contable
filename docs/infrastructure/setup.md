# Setup de Desarrollo

## Requisitos

- **Node.js** 18+ (recomendado 20+)
- **Docker** y Docker Compose
- **npm** como package manager

---

## Instalacion Rapida

```bash
# 1. Clonar e instalar
git clone <url-del-repositorio> nombre-proyecto
cd nombre-proyecto
npm install

# 2. Levantar PostgreSQL
docker-compose up -d db

# 3. Configurar variables de entorno
cp .env.example .env.local
# Editar .env.local con credenciales reales (Clerk, etc.)

# 4. Generar Prisma y aplicar schema
npm run db:generate
npm run db:push

# 5. (Opcional) Levantar MinIO para storage
docker-compose --profile storage up -d

# 6. Iniciar servidor de desarrollo
npm run dev
```

---

## Docker Compose

Archivo: `docker-compose.yml`

| Servicio | Imagen | Puerto | Profile |
|----------|--------|--------|---------|
| `db` | postgres:16-alpine | 5533:5432 | siempre |
| `minio` | minio/minio:latest | 9002:9000 (API), 9003:9001 (Console) | `storage` |
| `minio-init` | minio/mc:latest | - | `storage` |

```bash
# Solo PostgreSQL
docker-compose up -d db

# PostgreSQL + MinIO
docker-compose --profile storage up -d

# Detener todo
docker-compose --profile storage down
```

Credenciales por defecto:
- **PostgreSQL:** user `postgres`, password `postgres`, DB segun `instance.config.ts`
- **MinIO:** user `minioadmin`, password `minioadmin123`

El servicio `minio-init` crea automaticamente el bucket y configura el prefijo `public/` como accesible.

---

## Variables de Entorno

Todas las variables necesarias:

```env
# Base de Datos
POSTGRES_PASSWORD=postgres
DATABASE_URL=postgresql://postgres:postgres@localhost:5533/nahuel-boxer-db?schema=public

# Clerk (autenticacion)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...

# Resend (emails transaccionales)
RESEND_API_KEY=re_...
EMAIL_FROM=onboarding@resend.dev

# Storage (MinIO/R2)
STORAGE_PROVIDER=s3              # "s3" o "local"
S3_ENDPOINT=http://localhost:9002
S3_REGION=us-east-1
S3_BUCKET=nahuel-boxer-docs
S3_ACCESS_KEY=minioadmin
S3_SECRET_KEY=minioadmin123
S3_FORCE_PATH_STYLE=true         # true para MinIO, false para R2
S3_PUBLIC_URL=http://localhost:9002/nahuel-boxer-docs

# Lectura de facturas con IA (opcional; ver seccion siguiente)
# Las claves de IA ya no van aca: se cargan por empresa en la app.
# Solo hace falta ARCA_ENCRYPTION_KEY (tambien la usan las credenciales de ARCA):
ARCA_ENCRYPTION_KEY=             # 64 caracteres hex; generar con: openssl rand -hex 32

# Logging
NEXT_PUBLIC_SHOW_LOGS=true       # false para suprimir logs

# Docker (opcionales, usados por docker-compose)
POSTGRES_USER=postgres
POSTGRES_DB=nahuel-boxer-db
MINIO_ROOT_USER=minioadmin
MINIO_ROOT_PASSWORD=minioadmin123
```

---

## Lectura de facturas con IA (opcional)

La carga de facturas de compra y de venta desde un archivo (PDF o foto) usa un proveedor externo de IA. Codigo en `src/shared/lib/document-ai/`. **Se configura por empresa en la app**, en *Empresa → Administracion → Lectura con IA* (`/dashboard/company/document-ai`, permiso `company.general.users`): proveedor (Claude, MiniMax, Grok o DeepSeek), modelo y clave de cada proveedor. Ya no se usan las variables `ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`, `DOCUMENT_AI_PROVIDER` ni `DOCUMENT_AI_MODEL`.

**Requisito de la instancia:** `ARCA_ENCRYPTION_KEY`, 64 caracteres hexadecimales (`openssl rand -hex 32`). Las claves de IA se guardan cifradas con AES-256-GCM usando esa clave maestra (`src/shared/lib/crypto/credentials.server.ts`, la misma de las credenciales de ARCA). Se lee al momento de usarla. Sin ella, o si es invalida, la pantalla lo avisa y no deja guardar. Si cambia la clave maestra, las claves ya guardadas no se pueden descifrar: la pantalla pide volver a cargarlas y mientras tanto la funcion queda como no configurada (los listados no fallan).

Modelos disponibles: Claude `claude-opus-5-5` (por defecto), `claude-sonnet-5-5`, `claude-haiku-5-5`; MiniMax `MiniMax-M4`; Grok `grok-4.7` (por defecto) y `grok-4.3`; DeepSeek `deepseek-flash` (por defecto) y `deepseek-v4-pro` (no lee fotos). El modelo de respaldo `claude-opus-4-8` no se elige: se ofrece solo con autorizacion del usuario en pantalla.

Reglas:
- **Las claves nunca vuelven al navegador ni a un log**: al cliente solo llegan los ultimos 4 caracteres. No van en el repositorio, en imagenes Docker ni en variables `NEXT_PUBLIC_*`.
- **Sin configuracion de la empresa, "Cargar desde archivo" aparece deshabilitado** (con el enlace a la pantalla para quien puede configurarla) y la carga manual sigue funcionando igual.
- Si el proveedor activo es MiniMax, Grok o DeepSeek, la lectura con Claude solo se ofrece (con autorizacion del usuario en pantalla, cada vez) si la empresa tambien cargo la clave de Claude. El modelo de respaldo y la alternativa a Claude usan esa clave.
- `ANTHROPIC_BASE_URL`: con `NODE_ENV=production` se ignora y las lecturas con Claude van siempre a `https://api.anthropic.com`, para que una variable suelta no pueda mandar las facturas a otro servidor. Fuera de produccion se respeta (sirve para probar contra un stub local). Los otros proveedores usan URLs fijas: MiniMax `https://api.minimax.io/anthropic`, DeepSeek `https://api.deepseek.com/anthropic` (API compatible con Anthropic, mismo SDK) y Grok `https://api.grok.com/v1` (Responses API de xAI, con la libreria `openai`; los pedidos van con `store: false` para que xAI no guarde el documento).
- No definir en el servidor `ANTHROPIC_CUSTOM_HEADERS`: el SDK de Anthropic la lee del entorno y la agrega a cada pedido a Claude.

### Migracion

La migración `20261222101905_company_document_ai_settings` crea la tabla de configuración de IA por empresa e incluye además 4 `RENAME CONSTRAINT` sobre `accounting_settings`: reparan el desfasaje de nombres de FK que dejó la migración `20260625110000_iva_alicuotas_and_perceptions`. Es esperado; no requiere pasos manuales.

La migración `20261223120000_document_ai_xai_deepseek` agrega los valores `xai` y `deepseek` al enum de proveedores y las columnas `xai_key`, `xai_key_last4`, `deepseek_key` y `deepseek_key_last4` a la misma tabla. Se aplica con el paso normal del deploy, sin pasos manuales. La versión que usa Grok agrega la dependencia `openai` (queda en `package.json`, se instala con `npm ci`).

Que puede leer cada proveedor:

| Proveedor | Fotos (JPG/PNG/WEBP) | PDF con texto | PDF escaneado |
|-----------|----------------------|---------------|---------------|
| Claude | Si | Si (recibe el PDF) | Si |
| MiniMax | Si | Si (recibe el texto extraido) | **No** (se avisa y se ofrece Claude o subir una foto) |
| Grok (xAI) | Si | Si (recibe el texto extraido) | **No** (igual que MiniMax) |
| DeepSeek Flash | Si | Si (recibe el texto extraido) | **No** (igual que MiniMax) |
| DeepSeek V4 Pro | **No** (error `MODEL_NO_IMAGES`: se avisa y se ofrece Claude o usar DeepSeek Flash) | Si (recibe el texto extraido) | **No** |

**Privacidad:** el archivo de la factura se envia a un servicio externo (Anthropic, MiniMax, xAI o DeepSeek) para leerlo. Los logs de la aplicacion guardan proveedor, modelo, tokens, duracion y resultado; nunca el contenido del archivo ni las claves. Limite: 10 MB por archivo. Con Claude, una imagen no puede pasar de 10 MB ya codificada en base64 (unos 7,5 MB de archivo): si pasa, se avisa al usuario sin enviarla. La pantalla achica las fotos antes de subirlas, asi que en la practica solo pasa si el navegador no pudo achicarla.

**Errores de la cuenta del proveedor:** si la cuenta no tiene credito o llego a su limite de gasto, la API responde con error (un 400 sin codigo para falta de credito o para el limite que fija la organizacion; un 429 con `error_code` `enforced_spend_limit_reached` para el tope del tier; un 402 para facturacion; DeepSeek responde 402 cuando la cuenta no tiene saldo). `extract.server.ts` los reconoce (por `error_code`, por estado o por el comienzo del mensaje documentado) y muestra `ACCOUNT_LIMIT`: "La cuenta del proveedor de IA no tiene credito disponible o alcanzo su limite de gasto…". Con Claude, *Probar conexion* no lo detecta (consulta el modelo, que es gratis); MiniMax y DeepSeek hacen un pedido de 1 token y sí detectan la falta de saldo; Grok consulta el modelo y no lo detecta. El log "Falló la lectura del documento con IA" trae `result`, `reason` (`CREDIT_BALANCE`, `SPEND_LIMIT`, `BILLING`, `ORGANIZATION_ON_HOLD` o `INVALID_REQUEST` para el resto de los 400), `status`, `apiErrorType`, `errorCode` y `requestId`; nunca el texto del error, que puede citar el documento.

**Tiempo de una lectura:** hasta 120 s (intentos y reintentos incluidos). Si hay un proxy inverso delante de la app, ver el tiempo de espera en `docs/infrastructure/deployment.md`.

---

## Prisma

```bash
# Generar tipos TypeScript desde el schema
npm run db:generate

# Aplicar schema sin migraciones (desarrollo rapido)
npm run db:push

# Crear migracion (produccion)
npm run db:migrate

# Aplicar migraciones en produccion
npm run db:migrate:deploy

# Abrir Prisma Studio (UI para explorar datos)
npm run db:studio

# Seed inicial
npm run db:seed
```

El cliente Prisma se genera en `src/generated/prisma/` (no en `node_modules`). Se importa como:

```typescript
import { prisma } from '@/shared/lib/prisma';
import { Gender, VoucherType } from '@/generated/prisma/enums';
```

---

## Scripts npm

### Desarrollo
| Script | Comando | Descripcion |
|--------|---------|-------------|
| `dev` | `next dev --turbopack` | Servidor de desarrollo |
| `build` | `next build` | Build de produccion |
| `start` | `next start` | Servidor de produccion |

### Calidad
| Script | Comando | Descripcion |
|--------|---------|-------------|
| `lint` | `next lint` | Ejecutar ESLint |
| `lint:fix` | `next lint --fix` | Corregir ESLint |
| `format` | `prettier --write ...` | Formatear con Prettier |
| `format:check` | `prettier --check ...` | Verificar formato |
| `check-types` | `tsc --noEmit` | Verificar tipos TypeScript |

### Base de Datos
| Script | Comando | Descripcion |
|--------|---------|-------------|
| `db:generate` | `prisma generate` | Generar tipos Prisma |
| `db:push` | `prisma db push` | Push schema (dev) |
| `db:migrate` | `prisma migrate dev` | Crear migracion |
| `db:migrate:deploy` | `prisma migrate deploy` | Deploy migraciones |
| `db:studio` | `prisma studio` | UI de admin de BD |
| `db:seed` | `prisma db seed` | Seed inicial (geografía, empresa, roles y permisos) |
| `db:seed:demo` | `tsx prisma/seed-demo.ts` | Datos de prueba en todas las tablas de Comercial y Contabilidad. Borra y regenera los datos de la empresa (conserva usuarios, roles y permisos). Sólo corre contra bases locales |

### Testing E2E
| Script | Comando | Descripcion |
|--------|---------|-------------|
| `cy:open` | `cypress open` | Cypress en modo UI |
| `cy:run` | `cypress run` | Todos los tests (headless) |
| `cy:run:dashboard` | `cypress run --spec ...` | Solo tests de dashboard |
| `cy:run:commercial` | `cypress run --spec ...` | Solo tests comerciales |
| `cy:run:accounting` | `cypress run --spec ...` | Solo tests contables |
| `cy:run:company-general` | `cypress run --spec ...` | Solo tests usuarios/roles |
| `test:e2e` | start-server-and-test ... | Servidor + Cypress |

### Setup
| Script | Comando | Descripcion |
|--------|---------|-------------|
| `setup:instance` | `npx tsx scripts/setup-instance.ts` | Configurar nueva instancia |
