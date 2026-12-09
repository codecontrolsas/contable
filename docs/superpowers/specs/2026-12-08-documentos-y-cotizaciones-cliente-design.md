# Documentos y cotizaciones en la ficha del cliente

**Fecha:** 2026-12-08 · **Tamaño:** cambio chico (diseño corto) · **Parte 1 de 3**

## Intención

Codecontrol envía cotizaciones en PDF armadas fuera del sistema (ej. la propuesta
"Alphataco Fundadores" a Grúas Meyro) y necesita guardarlas junto al presupuesto
cargado en el sistema, y tenerlas a mano desde la ficha del cliente. También quiere
guardar documentos del cliente (ej. constancia de inscripción). Por ahora **solo
guardarlos**: sin tipos, vencimientos ni alertas.

## Objetivos

- Adjuntar uno o más PDFs a cada presupuesto (versiones de la propuesta).
- Carpeta "Documentos" por cliente para subir, ver, descargar y borrar archivos.
- Pestañas nuevas en la ficha del cliente: **Cotizaciones** y **Documentos**.

## No objetivos (quedan para las partes 2 y 3)

- Facturar en pesos cotizaciones en USD (tipo de cambio de emisión, diferencia de
  cambio al cobrar → ND / NC). Parte 2.
- Líneas "por consumo" sin cantidad fija (adicionales por hora) y ofrecer los ítems
  aceptados pendientes al crear una factura. Parte 3.
- Control documental de clientes (tipos obligatorios, vencimientos, alertas): no se
  extiende el módulo Documentos.

## Enfoques considerados

- **A. Dos carpetas separadas (elegido).** `QuoteAttachment` por presupuesto y
  `ContractorAttachment` por cliente. Cada archivo vive donde se lo busca, admite
  versiones, mismo patrón que `ExpenseAttachment`.
- B. Una sola carpeta por cliente con el PDF de la cotización marcado con su
  presupuesto. Mezcla papeles administrativos con propuestas y obliga a ir al cliente
  a buscar el PDF del presupuesto.
- C. Un único `documentKey` en `Quote`. No permite versiones.

## Diseño

**Modelo (Prisma, una migración):**

- `QuoteAttachment` — `id, quoteId (FK cascade), fileName, fileKey, fileSize,
  mimeType, uploadedBy, createdAt`. `@@index([quoteId])`, `@@map("quote_attachments")`.
- `ContractorAttachment` — mismos campos con `contractorId (FK cascade)` y además
  `companyId` para filtrar por empresa. `@@map("contractor_attachments")`.

**Server actions** (con `checkPermission` y `getActiveCompanyId`, verificando que el
presupuesto / cliente sea de la empresa):

- Presupuestos (`commercial.quotes`): subir (`update`), listar y URL de descarga
  (`view`), borrar (`update`). Se permite adjuntar en cualquier estado del
  presupuesto: el PDF suele subirse cuando ya está Enviado o Aceptado.
- Clientes (`commercial.clients`): subir (`update`), listar y URL (`view`),
  borrar (`delete`).
- Storage: `{empresa}/comercial/presupuestos/{número}/` y
  `{empresa}/comercial/clientes/{cliente}/documentos/`.
- `deleteQuote` (solo borradores) borra también los archivos del storage antes de
  borrar el presupuesto.

**Archivos aceptados:**

- Presupuestos: **solo PDF**, hasta 10 MB.
- Documentos del cliente: PDF e imágenes (JPG/PNG), hasta 10 MB. *(Mi decisión: una
  constancia puede llegar como foto o captura.)*
- El archivo viaja en `FormData` (no como `number[]` como en Gastos, que multiplica el
  tamaño del request y choca con el límite de 15 MB de server actions).

**UI:**

- Detalle del presupuesto: tarjeta "Documentos adjuntos" con `_FileDropzone`, lista
  (nombre, fecha, tamaño, quién lo subió), ver/descargar y borrar con `AlertDialog`.
- Ficha del cliente, pestaña **Cotizaciones**: tabla con número, fecha, vencimiento,
  estado, moneda, total y cantidad de PDFs; botón para ver el último PDF y link al
  detalle del presupuesto; botón "Nuevo presupuesto" para el cliente.
- Ficha del cliente, pestaña **Documentos**: misma tarjeta de adjuntos que el
  presupuesto (componente compartido en `shared/components/common/`, parametrizado con
  las acciones), para no duplicar la lista/subida.
- Responsive; botones según `usePermissions`.

**Documentación:** guía de usuario (`_ClientsGuide` / presupuestos en la guía
comercial), `docs/modules/commercial.md` y `docs/architecture/data-model.md`.
Test unitario de la validación de archivos (tipo/tamaño). No hay carpeta `cypress/`
en el repo: los E2E no aplican.

## Queda a criterio del implementador

- Nombre exacto de componentes y textos de botones.
- Si el "Nuevo presupuesto" desde el cliente precarga el cliente vía query param
  (preferible) o solo navega al alta.
