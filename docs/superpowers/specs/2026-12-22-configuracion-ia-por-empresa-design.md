# Configuración de la lectura con IA por empresa

**Fecha:** 2026-12-22 · **Tamaño:** cambio mediano · **Estado:** aprobado por el usuario el 2026-12-22

## Intención

El usuario no veía los botones "Cargar desde archivo" porque la clave de la IA iba en variables de
entorno del servidor. Pidió que **la clave, el proveedor y el modelo se carguen desde la interfaz**,
por empresa. Reemplaza el no objetivo "Pantalla para cargar claves: van en variables de entorno" del
spec `2026-12-21-carga-de-comprobantes-con-ia-design.md`.

## Objetivos

1. Pantalla **Empresa → Administración → "Lectura con IA"** (`/dashboard/company/document-ai`).
2. Por empresa: proveedor activo (Claude o MiniMax), modelo de una lista, una clave por proveedor.
3. Las claves se escriben y nunca se vuelven a mostrar (solo los últimos 4 caracteres: "•••• 4f2a").
   "Cambiar" y "Quitar" por clave.
4. "Probar conexión": Claude lista los modelos (sin costo); MiniMax hace un pedido mínimo (centavos).
5. Sin configuración, "Cargar desde archivo" se muestra **deshabilitado** con "Configurá la lectura con
   IA"; para quien tiene permiso de configurarla, ese aviso es un enlace a la pantalla.
6. Las variables `ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`, `DOCUMENT_AI_PROVIDER` y
   `DOCUMENT_AI_MODEL` dejan de usarse.

## No objetivos

- Configuración única para todo el sistema (el usuario eligió por empresa).
- Medir o limitar el consumo por empresa.
- Más proveedores (OpenAI, Gemini).

## Anti-objetivos

- Que una clave se guarde sin cifrar, viaje al navegador o aparezca en un log.
- Que se use otro modelo o proveedor sin autorización del usuario en pantalla (regla vigente).
- Que una empresa pueda leer o usar la clave de otra.

## Decisiones

- **Permiso:** `company.general.users` (`view` para ver la pantalla, `update` para guardar y probar),
  el mismo que la pantalla "Módulos". No hace falta permiso nuevo ni migración de permisos.
- **Cifrado:** AES-256-GCM con la clave maestra `ARCA_ENCRYPTION_KEY` del servidor (64 caracteres hex),
  la misma que usan las credenciales de ARCA. El cifrado se mueve a `src/shared/lib/crypto` y ARCA lo
  reutiliza. Sin esa variable la pantalla lo avisa y no deja guardar claves; la lectura queda deshabilitada.
- **Modelos ofrecidos:** Claude: `claude-opus-5-5` (recomendado, por defecto), `claude-sonnet-5-5`,
  `claude-haiku-5-5`. MiniMax: `MiniMax-M4`. El de respaldo `claude-opus-4-8` no se elige: se ofrece
  como hoy, con autorización, si hay clave de Claude.
- **Alternativas:** con MiniMax activo, leer con Claude solo se ofrece si la empresa también cargó la clave
  de Claude (igual que hoy con las variables).
- **`ANTHROPIC_BASE_URL`** sigue respetándose fuera de producción (stub de pruebas).
- **Rama:** `feat/ai-company-settings`, sobre `feat/ai-sales-invoices` (PR #42). El PR va contra `dev`
  cuando #42 esté integrado.

## Enfoques considerados

- Variables de entorno (lo actual): descartado por el usuario.
- Una configuración para todo el sistema: descartado por el usuario (por empresa).
- Claves en la base sin cifrar: descartado, un backup de la base las expondría.

## Queda a criterio de quien construye

Modelo de datos exacto, división de componentes, textos de la pantalla y cómo se cachea la
configuración dentro de un mismo pedido.
