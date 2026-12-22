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
DOCUMENT_AI_PROVIDER=anthropic   # "anthropic" (por defecto) o "minimax"
ANTHROPIC_API_KEY=               # clave de Anthropic (obligatoria si el proveedor es anthropic)
MINIMAX_API_KEY=                 # clave de MiniMax (obligatoria si el proveedor es minimax)
DOCUMENT_AI_MODEL=               # opcional: modelo del proveedor elegido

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

La carga de facturas de compra desde un archivo (PDF o foto) usa un proveedor externo de IA. Codigo en `src/shared/lib/document-ai/` (`config.server.ts` lee las variables). Hoy solo esta implementada para **facturas de compra**.

| Variable | Obligatoria | Por defecto | Descripcion |
|----------|-------------|-------------|-------------|
| `DOCUMENT_AI_PROVIDER` | No | `anthropic` | Proveedor que lee: `anthropic` o `minimax` (sin importar mayusculas). Otro valor deja la funcion deshabilitada |
| `ANTHROPIC_API_KEY` | Si, con `anthropic` | — | Clave de Anthropic. Se crea en https://console.anthropic.com (API keys) |
| `MINIMAX_API_KEY` | Si, con `minimax` | — | Clave de MiniMax. Se crea en la consola de desarrolladores de https://platform.minimax.io |
| `DOCUMENT_AI_MODEL` | No | `claude-opus-5-5` (anthropic) / `MiniMax-M4` (minimax) | Modelo a usar. Aplica **solo** al proveedor configurado |

Reglas:
- **Las claves van unicamente en el entorno del servidor** (`.env` local no versionado, o las variables del servicio en el deploy). Nunca en el repositorio, en imagenes Docker ni en variables `NEXT_PUBLIC_*`. Al cliente solo llega el nombre del proveedor, nunca la clave.
- **Sin la clave del proveedor elegido la funcion queda oculta** (no aparece "Cargar desde archivo") y la carga manual sigue funcionando igual.
- Si el proveedor es `minimax`, la lectura con Claude solo se ofrece (con autorizacion del usuario en pantalla, cada vez) si tambien esta `ANTHROPIC_API_KEY`. El modelo de respaldo `claude-opus-4-8` y la alternativa a Claude usan `ANTHROPIC_API_KEY`.
- `ANTHROPIC_BASE_URL`: con `NODE_ENV=production` se ignora y las lecturas con Claude van siempre a `https://api.anthropic.com`, para que una variable suelta no pueda mandar las facturas a otro servidor. Fuera de produccion se respeta (sirve para probar contra un stub local). MiniMax usa una URL fija (`https://api.minimax.io/anthropic`).
- No definir en el servidor `ANTHROPIC_CUSTOM_HEADERS`: el SDK de Anthropic la lee del entorno y la agrega a cada pedido a Claude.

Que puede leer cada proveedor:

| Proveedor | Fotos (JPG/PNG/WEBP) | PDF con texto | PDF escaneado |
|-----------|----------------------|---------------|---------------|
| Claude | Si | Si (recibe el PDF) | Si |
| MiniMax | Si | Si (recibe el texto extraido) | **No** (se avisa y se ofrece Claude o subir una foto) |

**Privacidad:** el archivo de la factura se envia a un servicio externo (Anthropic o MiniMax) para leerlo. Los logs de la aplicacion guardan proveedor, modelo, tokens, duracion y resultado; nunca el contenido del archivo ni las claves. Limite: 10 MB por archivo. Con Claude, una imagen no puede pasar de 10 MB ya codificada en base64 (unos 7,5 MB de archivo): si pasa, se avisa al usuario sin enviarla. La pantalla achica las fotos antes de subirlas, asi que en la practica solo pasa si el navegador no pudo achicarla.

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
