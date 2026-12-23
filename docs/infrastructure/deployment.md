# Deploy y Multi-instancia

## Migraciones automaticas en el deploy (Docker)

El contenedor de produccion aplica las migraciones de Prisma **automaticamente** al
arrancar, antes de levantar el servidor. No hace falta correr `prisma migrate deploy`
manualmente tras un deploy.

Como funciona:
- El `Dockerfile` copia el CLI de Prisma + engines al stage `runner` (el output
  standalone de Next.js no los incluye).
- El `ENTRYPOINT` es `docker-entrypoint.sh`, que ejecuta
  `node node_modules/prisma/build/index.js migrate deploy` y luego `node server.js`.
- Si las migraciones fallan, el contenedor **no arranca** (fail-fast), evitando servir
  contra una BD con el schema desactualizado.

Seguridad ante multiples replicas (Docker Swarm):
- `prisma migrate deploy` toma un advisory lock en Postgres, asi que aunque varias
  replicas arranquen a la vez, solo una aplica las migraciones y el resto continua
  sin reaplicarlas. No hay condiciones de carrera.

Requisitos:
- `DATABASE_URL` debe estar disponible como variable de entorno en el contenedor.
- Las migraciones versionadas viven en `prisma/migrations/` (se copian a la imagen).

---

## Zona horaria (TZ)

**No se define `TZ` en el contenedor ni en la plataforma** (ni Docker ni nixpacks): el servidor corre en UTC. Fijar un `TZ` global cambia los limites de dia de todo el servidor y desplaza los reportes contables (rangos de fechas armados con `setHours`/moment locales, asientos guardados a 00:00 UTC).

Las fechas fiscales (fecha de emision de los comprobantes, `CbteFch` y demas fechas que se informan a ARCA, ventana de fechas, PDF y QR, vencimiento del CAE) no dependen de la zona del servidor: usan el **offset fijo de Argentina (-03:00, sin horario de verano)** a traves de `toFiscalDate` / `formatFiscalDate` / `parseFiscalDate` (`src/shared/utils/fiscal-date.ts`), el mismo criterio que `import-dates.ts`.

## Migracion de facturas de compra (carga desde archivo)

El release que agrega la carga de facturas de compra desde archivo incluye la migracion `20261221140000_purchase_invoice_unique_voucher_type`. Se aplica con el paso normal del deploy (`prisma migrate deploy` del entrypoint), sin pasos manuales. **Cambia el indice unico de `purchase_invoices`** para incluir el tipo de comprobante: pasa de `(company_id, supplier_id, full_number)` a `(company_id, supplier_id, voucher_type, full_number)`. Solo relaja la restriccion, asi que no puede fallar por datos existentes.

## Lectura con IA en el deploy

La funcion es opcional y **ya no se configura con variables de entorno de IA**: cada empresa carga su proveedor, modelo y claves en *Empresa → Lectura con IA*. Lo unico que necesita la instancia es `ARCA_ENCRYPTION_KEY` (64 hex, `openssl rand -hex 32`), con la que se cifran las claves; mantenerla estable entre deploys, porque si cambia hay que volver a cargar las claves. Detalle en `docs/infrastructure/setup.md`. Sin configuracion la funcion queda deshabilitada. Las lecturas envian el archivo a un servicio externo.

La migracion `20261222101905_company_document_ai_settings` se aplica con el paso normal del deploy. Incluye 4 `RENAME CONSTRAINT` sobre `accounting_settings` que reparan el desfasaje de nombres de FK dejado por la migracion `20260625110000_iva_alicuotas_and_perceptions`; es esperado.

- **No hace falta (ni sirve) `ANTHROPIC_BASE_URL` en produccion:** con `NODE_ENV=production` las lecturas con Claude van siempre a `https://api.anthropic.com`, aunque esa variable este definida. Solo se respeta fuera de produccion, para pruebas con un stub local. Tampoco definir `ANTHROPIC_CUSTOM_HEADERS`.
- **Tiempo de espera del proxy:** una lectura puede tardar hasta **120 s**. Si delante de la app hay un proxy inverso o balanceador (nginx, Traefik, Cloudflare, etc.), su tiempo de espera de respuesta tiene que ser de **al menos ~130 s** para la app. Con menos, las lecturas largas fallan con un error generico del proxy, y el proveedor de IA igual las cobra. Ojo: Cloudflare corta a los **100 s** por defecto (error 524); en ese caso hay que subir el limite o servir la app sin pasar por su proxy.

---

## Build de Produccion

```bash
npm run build    # Genera el build optimizado
npm run start    # Inicia el servidor de produccion
```

Antes del build, verificar:
```bash
npm run check-types   # Sin errores de TypeScript
npm run lint          # Sin errores de ESLint
```

---

## Multi-instancia

El proyecto esta disenado para ser clonado y configurado para diferentes clientes. Cada instancia es un deploy independiente con su propia BD, storage y configuracion.

### Archivo de Configuracion

Archivo: `instance.config.ts`

```typescript
export const instanceConfig: InstanceConfig = {
  // Identificador unico (lowercase, sin espacios)
  id: 'mi-cliente',

  // Branding (visible en la UI)
  name: 'Mi Cliente S.A.',
  shortName: 'MC',        // 2-3 caracteres, para el logo
  description: 'Sistema de gestion - Mi Cliente',

  // Puertos (cambiar si hay multiples instancias en la misma maquina)
  ports: {
    app: 3000,             // Next.js
    database: 5432,        // PostgreSQL
    minioApi: 9000,        // MinIO S3 API
    minioConsole: 9001,    // MinIO Web Console
  },

  // Base de datos
  database: {
    name: 'mi-cliente-db',
    user: 'postgres',
  },

  // Storage
  storage: {
    bucket: 'mi-cliente-docs',
    region: 'us-east-1',
  },
};
```

### Setup Automatico

```bash
# Despues de editar instance.config.ts:
npm run setup:instance
```

El script `scripts/setup-instance.ts` actualiza automaticamente:
- `.env` - Variables de entorno con puertos y nombres correctos
- `docker-compose.yml` - Puertos y nombres de servicios
- `package.json` - Nombre del proyecto

**No editar manualmente** los archivos generados, ya que el script los sobrescribe.

### Ejemplo: Multiples Instancias

```
Instancia A:  app=3000, db=5432, minio=9000/9001
Instancia B:  app=3001, db=5533, minio=9002/9003
Instancia C:  app=3002, db=5534, minio=9004/9005
```

Cada instancia tiene su propio `docker-compose.yml` con puertos unicos.

---

## Checklist de Deploy

1. Editar `instance.config.ts` con datos del cliente
2. Ejecutar `npm run setup:instance`
3. Configurar credenciales en `.env`:
   - `CLERK_SECRET_KEY` y `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `RESEND_API_KEY`
   - `ARCA_ENCRYPTION_KEY` (64 hex): cifra las claves de la lectura de facturas con IA (se cargan por empresa en la app; ver setup.md)
   - Credenciales de storage (S3/R2)
4. Levantar servicios: `docker-compose --profile storage up -d`
5. Generar Prisma: `npm run db:generate`
6. Aplicar migraciones: `npm run db:migrate:deploy`
7. Seed inicial: `npm run db:seed`
8. Build: `npm run build`
9. Start: `npm run start`
