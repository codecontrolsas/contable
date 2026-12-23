# Módulo Commercial - Documentación Completa

**Rutas:** `/dashboard/commercial/*`
**Archivos:** `src/modules/commercial/`

El módulo más extenso. Cubre el ciclo completo de ventas (order-to-cash) y compras (procure-to-pay) con cumplimiento fiscal argentino (AFIP).

---

## Índice

1. [Sub-módulos y Estructura](#sub-módulos)
2. [Modelo de Datos](#modelo-de-datos)
3. [Ciclo de Vida de Entidades](#ciclo-de-vida-de-entidades)
4. [Flujos de Negocio](#flujos-de-negocio)
5. [Efectos Secundarios por Entidad](#efectos-secundarios-por-entidad)
6. [Impacto en Stock](#impacto-en-stock)
7. [Cuenta Corriente (Cliente / Proveedor)](#cuenta-corriente)
8. [Compensación Automática de NC](#compensación-automática-de-nc)
9. [Integración Contable](#integración-contable)
10. [Retenciones](#retenciones)
11. [Reglas de Validación](#reglas-de-validación)
12. [Tabla Resumen de Efectos](#tabla-resumen-de-efectos)
13. [Archivos Clave](#archivos-clave)

---

## Sub-módulos

### CRM

| Feature | Ruta | Descripción |
|---------|------|-------------|
| Clientes | `/company/commercial/clients` | CRUD, cuenta corriente |
| Leads | `/company/commercial/leads` | Pipeline de ventas |
| Contactos | `/company/commercial/contacts` | Directorio de contactos |
| Cotizaciones | `/company/commercial/quotes` | Presupuestos |

### Productos

| Feature | Ruta | Descripción |
|---------|------|-------------|
| Productos | `/commercial/products` | CRUD, tipo PRODUCT/SERVICE/COMBO, barcode |
| Categorías | `/commercial/categories` | Árbol jerárquico (parentId) |
| Listas de Precios | `/commercial/price-lists` | Precios por producto, lista default |

### Proveedores

| Feature | Ruta | Descripción |
|---------|------|-------------|
| Proveedores | `/commercial/suppliers` | CRUD con condición fiscal, cuenta corriente |

### Estructura de Carpetas

```
commercial/
├── clients/                        # Gestión de clientes
│   ├── list/                       # Listado + formulario
│   └── detail/                     # Detalle + Cuenta Corriente
│
├── suppliers/                      # Gestión de proveedores
│   └── features/
│       ├── list/                   # Listado + formulario
│       ├── detail/                 # Detalle + Cuenta Corriente
│       └── shared/
│
├── products/                       # Catálogo de productos
│   └── features/
│       ├── list/ | create/ | detail/ | edit/
│       ├── categories/             # Categorías (rubros)
│       ├── price-lists/            # Listas de precios
│       ├── search/                 # Búsqueda global
│       └── shared/
│
├── purchases/                      # Módulo de Compras
│   └── features/
│       ├── purchase-orders/        # Órdenes de Compra (OC)
│       ├── receiving-notes/        # Remitos de Recepción
│       ├── invoices/               # Facturas de Compra
│       └── reports/                # Reportes de compras
│
├── sales/                          # Módulo de Ventas
│   └── features/
│       ├── invoices/               # Facturas de Venta
│       ├── points-of-sale/         # Puntos de Venta AFIP
│       └── reports/                # Reportes de ventas
│
├── treasury/                       # Tesorería
│   └── features/
│       ├── receipts/               # Recibos de Cobro
│       ├── payment-orders/         # Órdenes de Pago
│       ├── bank-accounts/          # Cuentas Bancarias
│       ├── bank-movements/         # Movimientos Bancarios
│       ├── cash-registers/         # Cajas Registradoras
│       ├── sessions/               # Sesiones de Caja
│       ├── movements/              # Movimientos de Caja
│       ├── checks/                 # Cheques
│       ├── cashflow/               # Análisis de Cashflow
│       └── cashflow-projections/   # Proyecciones de Flujo
│
├── warehouses/                     # Inventario
│   └── features/
│       ├── list/                   # Depósitos CRUD
│       ├── stock/                  # Stock por depósito/producto
│       ├── movements/              # Ajustes y Transferencias
│       └── shared/
│
├── expenses/                       # Gastos
├── leads/                          # Leads comerciales
├── quotes/                         # Presupuestos (list, create, edit, detail, versions)
├── contacts/                       # Contactos
└── overview/                       # Dashboard comercial
```

---

## Modelo de Datos

### Flujo de Compras

```
PurchaseOrder (OC)
│  status: DRAFT → PENDING_APPROVAL → APPROVED → PARTIALLY_RECEIVED → COMPLETED / CANCELLED
│  invoicingStatus: NOT_INVOICED → PARTIALLY_INVOICED → FULLY_INVOICED
│
├── PurchaseOrderLine[]
│   ├── quantity          # Cantidad pedida
│   ├── receivedQty       # Cantidad recibida (via Remitos)
│   └── invoicedQty       # Cantidad facturada (via Facturas)
│
├── PurchaseOrderInstallment[]   # Cuotas de pago (opcional)
│   └── purchaseInvoiceId        # Link a factura que cubre la cuota
│
├── ReceivingNote[]              # Remitos (1 OC → N Remitos)
│   ├── purchaseOrderId
│   ├── purchaseInvoiceId?       # Link opcional a factura
│   └── ReceivingNoteLine[]
│       └── purchaseOrderLineId  # Link a línea de OC
│
└── PurchaseInvoice[]            # Facturas (1 OC → N Facturas)
    ├── purchaseOrderId?         # Link opcional a OC
    ├── PurchaseInvoiceLine[]
    │   └── purchaseOrderLineId? # Link a línea de OC
    └── status: DRAFT → CONFIRMED → PAID / PARTIAL_PAID / CANCELLED
```

### Flujo de Ventas

```
SalesInvoice (FC)
│  status: DRAFT → CONFIRMED → PAID / PARTIAL_PAID / CANCELLED
│  voucherType: FACTURA_A/B/C, NOTA_CREDITO_A/B/C, NOTA_DEBITO_A/B/C
│
├── SalesInvoiceLine[]
├── pointOfSaleId           # Punto de Venta AFIP
├── customerId
├── originalInvoiceId?      # Para NC/ND: factura original
├── currency                # Moneda de referencia (ARS por defecto; USD = cotizada en dólares)
├── exchangeRate?           # TC de emisión (USD)
├── foreignTotal?           # Total en la moneda de referencia
├── generatedByReceiptId?   # ND/NC por diferencia de cambio: recibo que la generó
│
├── ReceiptItem[]           # Pagos recibidos
│   ├── amount
│   └── receiptId
│
└── SalesCreditNoteApplication[]  # NC aplicadas
    ├── creditNoteId
    └── amount
```

### Presupuestos y Documentos de Cliente

```
Quote (Presupuesto)
│  status: DRAFT → SENT → ACCEPTED → COMPLETED  (REJECTED / EXPIRED)
│  currency: ARS | USD | ...
│
├── QuoteLine[]             # invoicedQty / deliveredQty para conversión parcial
└── QuoteAttachment[]       # PDFs enviados al cliente (versiones), solo PDF ≤ 10 MB

Contractor (Cliente)
└── ContractorAttachment[]  # Documentos del cliente (constancia, etc.), PDF/JPG/PNG ≤ 10 MB
```

- Los adjuntos se suben por `FormData` (campo `file`) y se validan en cliente y servidor con
  `validateAttachmentFile()` (`shared/utils/attachments.ts`). Si el navegador no informa el MIME,
  se deduce por la extensión.
- Storage: `{empresa}/comercial/presupuestos/{número}/` y
  `{empresa}/comercial/clientes/{cliente}/documentos/`.
- Permisos: presupuestos `commercial.quotes` (ver `view`, subir/borrar `update`);
  documentos de cliente `commercial.clients` (ver `view`, subir `update`, borrar `delete`).
- `deleteQuote` (solo borradores) borra primero los archivos del storage; las filas caen por cascada.
- Subir, borrar y obtener URL devuelven `ActionResult` (`shared/utils/action-result.ts`) en lugar de lanzar:
  en producción Next.js oculta el mensaje de los errores lanzados por server actions. Los
  `UserFacingError` llegan tal cual al usuario; el resto se muestra con un mensaje genérico.
- La UI abre los archivos con `openInNewTab()` (abre la pestaña antes del `await`, para Safari/iOS).
- En la ficha del cliente, documentos y cotizaciones se cargan con `withFallback()`: si fallan, la
  ficha se muestra igual con la pestaña vacía.
- La ficha del cliente muestra las pestañas **Cotizaciones** (`getClientQuotes`) y **Documentos**
  (`getClientAttachments`). Sin permiso de presupuestos, la pestaña queda vacía.
- "Nuevo presupuesto" desde la ficha navega a `/dashboard/company/commercial/quotes/new?customerId=…`
  y precarga el cliente si está activo.

### Tesorería - Recibos de Cobro

```
Receipt (Recibo)
│  status: DRAFT → CONFIRMED → CANCELLED (anulación)
│  customerId
│
├── ReceiptItem[]               # Facturas que se pagan
│   ├── invoiceId (SalesInvoice)
│   ├── amount                  # Pesos imputados a la factura
│   ├── exchangeRate?           # TC de cobro (facturas en USD)
│   ├── foreignAmount?          # USD cancelados
│   └── exchangeDifference?     # Pesos, con signo (+ ND / − NC)
│
├── generatedDocuments[]        # ND/NC por diferencia de cambio (SalesInvoice.generatedByReceiptId)
│
├── ReceiptPayment[]            # Medios de pago
│   ├── paymentMethod: CASH / TRANSFER / CHECK / CARD
│   ├── cashRegisterId?         # Si paga en efectivo
│   ├── bankAccountId?          # Si paga por transferencia
│   └── amount
│
├── ReceiptWithholding[]        # Retenciones sufridas
│   ├── taxType: GANANCIAS / IVA / IIBB / SUSS
│   ├── rate
│   └── amount
│
└── journalEntryId              # Asiento contable generado
```

### Tesorería - Órdenes de Pago

```
PaymentOrder (OP)
│  status: DRAFT → CONFIRMED
│  supplierId?
│
├── PaymentOrderItem[]          # Facturas/Gastos que se pagan
│   ├── invoiceId? (PurchaseInvoice)
│   ├── expenseId?
│   └── amount
│
├── PaymentOrderPayment[]       # Medios de pago
│   ├── paymentMethod: CASH / TRANSFER / CHECK / CARD
│   ├── cashRegisterId?
│   ├── bankAccountId?
│   └── amount
│
├── PaymentOrderWithholding[]   # Retenciones emitidas
│   ├── taxType
│   ├── rate
│   └── amount
│
└── journalEntryId
```

### Bancos

```
BankAccount
├── balance: Decimal            # Saldo actual
├── status: ACTIVE / INACTIVE
├── accountId?                  # Cuenta contable vinculada
│
└── BankMovement[]
    ├── type: DEPOSIT / WITHDRAWAL / TRANSFER_IN / TRANSFER_OUT
    │         CHECK / DEBIT / FEE / INTEREST
    ├── amount
    ├── reconciled: Boolean
    ├── receiptId?              # Link a Recibo
    └── paymentOrderId?         # Link a OP
```

### Cajas

```
CashRegister
├── code, name, location
├── isDefault: Boolean
│
└── CashRegisterSession[]
    ├── status: OPEN / CLOSED
    ├── openingBalance
    ├── expectedBalance         # Calculado por movimientos
    ├── actualBalance           # Conteo físico al cerrar
    ├── difference              # actualBalance - expectedBalance
    │
    └── CashMovement[]
        ├── type: OPENING / INCOME / EXPENSE / CLOSING / ADJUSTMENT
        ├── amount
        └── reference           # Número de Recibo/OP
```

### Inventario

```
Warehouse
├── type: MAIN / SECONDARY / TRANSIT
│
└── WarehouseStock[]
    ├── productId
    ├── quantity                 # Stock actual
    ├── reservedQty             # Reservado
    └── availableQty = quantity - reservedQty

StockMovement
├── type: PURCHASE / SALE / RETURN / ADJUSTMENT
│         TRANSFER_IN / TRANSFER_OUT / LOSS
├── quantity                    # Con signo: + entrada, - salida
├── referenceType               # purchase_invoice, sale_invoice, etc.
└── referenceId
```

---

## Ciclo de Vida de Entidades

### Orden de Compra (PurchaseOrder)

```
DRAFT ──→ PENDING_APPROVAL ──→ APPROVED ──→ PARTIALLY_RECEIVED ──→ COMPLETED
  │            │                   │
  │            ↓                   │
  │         DRAFT (reject)         │
  │                                │
  ↓            ↓                   ↓
CANCELLED ←────────────────────────

invoicingStatus (independiente del status de recepción):
NOT_INVOICED → PARTIALLY_INVOICED → FULLY_INVOICED
```

**Transiciones manuales:**
- `submitForApproval()`: DRAFT → PENDING_APPROVAL
- `approvePurchaseOrder()`: PENDING_APPROVAL → APPROVED (setea `approvedBy`, `approvedAt`)
- `rejectPurchaseOrder()`: PENDING_APPROVAL → DRAFT
- `cancelPurchaseOrder()`: Cualquier estado (excepto CANCELLED/COMPLETED) → CANCELLED
- `deletePurchaseOrder()`: Solo si DRAFT

**Transiciones automáticas (por Remitos):**
- APPROVED → PARTIALLY_RECEIVED (cuando se confirma un remito parcial)
- PARTIALLY_RECEIVED → COMPLETED (cuando todo fue recibido: receivedQty >= quantity en todas las líneas)

**Transiciones automáticas (por Facturas):**
- NOT_INVOICED → PARTIALLY_INVOICED (cuando se confirma primera factura vinculada)
- PARTIALLY_INVOICED → FULLY_INVOICED (cuando invoicedQty >= quantity en todas las líneas)

### Remito de Recepción (ReceivingNote)

```
DRAFT ──→ CONFIRMED ──→ CANCELLED (revierte stock)
```

### Factura de Compra (PurchaseInvoice)

```
DRAFT ──→ CONFIRMED ──→ PAID
              │             ↑
              │         PARTIAL_PAID
              │
              ↓
         CANCELLED (solo si no PAID/PARTIAL_PAID, revierte stock + invoicedQty + asiento)
```

### Factura de Venta (SalesInvoice)

```
DRAFT ──→ CONFIRMED ──→ PAID
              │             ↑
              │         PARTIAL_PAID
              │
              ↓
         CANCELLED (solo si no tiene cobros confirmados; revierte stock y asiento, libera NC y remitos)
```

### Tipos de Comprobante (VoucherType)

| Tipo | Uso |
|------|-----|
| FACTURA_A | RI a RI |
| FACTURA_B | RI a MT/EX/CF |
| FACTURA_C | MT a cualquiera |
| NOTA_CREDITO_A/B/C | Nota de crédito (devolución/ajuste) |
| NOTA_DEBITO_A/B/C | Nota de débito (recargo) |
| RECIBO | Consumidor Final/MT |

### Matriz AFIP

| Emisor (empresa) | Receptor | Comprobantes permitidos |
|-------------------|----------|------------------------|
| RESPONSABLE_INSCRIPTO | RESPONSABLE_INSCRIPTO | FA, NC_A, ND_A |
| RESPONSABLE_INSCRIPTO | MT/EX/CF | FB, NC_B, ND_B |
| MONOTRIBUTISTA | Cualquiera | FC, NC_C, ND_C, RECIBO |
| EXENTO | Cualquiera | FB, NC_B, ND_B |

### Recibo / Orden de Pago

```
Recibo:        DRAFT ──→ CONFIRMED ──→ CANCELLED (cancelReceipt, revierte caja/banco/cheques/asiento)
Orden de Pago: DRAFT ──→ CONFIRMED (no se cancela)
```

### Gasto (Expense)

```
PENDING ──→ PAID / PARTIAL_PAID (via OP) ──→ CANCELLED
```

---

## Flujos de Negocio

### Flujo Completo de Compra

```
1. Crear OC (DRAFT)
   ↓
2. Enviar a Aprobación → PENDING_APPROVAL
   ↓
3. Aprobar → APPROVED
   ↓
4a. Crear Remito de Recepción → Confirmar
    ├── Stock: +cantidad en depósito destino
    ├── OC.status: PARTIALLY_RECEIVED / COMPLETED
    └── OC.lines[].receivedQty: +cantidad
   ↓
4b. Crear Factura de Compra (linkeada a OC) → Confirmar
    ├── Stock: +cantidad (SOLO si no hay remitos confirmados)
    ├── OC.invoicingStatus: PARTIALLY_INVOICED / FULLY_INVOICED
    ├── OC.lines[].invoicedQty: +cantidad
    └── Asiento Contable: creado
   ↓
5. Crear Orden de Pago → Confirmar
   ├── Factura.status: PAID / PARTIAL_PAID
   ├── BankMovement / CashMovement: creado
   └── Asiento Contable: creado
```

### Flujo Completo de Venta

```
1. Crear Factura de Venta (DRAFT)
   ↓
2. Confirmar Factura
   ├── Stock: -cantidad (descontado del depósito principal)
   └── Asiento Contable: creado
   ↓
3. Crear Recibo de Cobro → Confirmar
   ├── Factura.status: PAID / PARTIAL_PAID
   ├── BankMovement / CashMovement: creado
   └── Asiento Contable: creado
```

### Flujo de Nota de Crédito

```
1. Crear NC (DRAFT) — puede linkear a factura original vía originalInvoiceId
   ↓
2. Confirmar NC
   ├── Stock: RESTAURADO (ventas: +qty / compras: -qty)
   ├── Asiento Contable: creado
   └── Auto-compensación: NC se aplica contra facturas pendientes (FIFO)
       ├── Factura.status → PARTIAL_PAID / PAID
       └── NC.status → PARTIAL_PAID / PAID
```

### Facturación en Dólares y Diferencia de Cambio

La factura se emite **en pesos** (a ARCA siempre `PES`, cotización 1) con una moneda de referencia.

```
1. Factura con currency = USD
   ├── Precios cargados en USD (misma semántica de letra: A/C neto, B IVA incluido)
   ├── Precio en pesos = round(USD × TC emisión, 2)   ← computeInvoiceAmounts (invoice-calculations.ts)
   └── foreignTotal = round(total / TC emisión, 2)
   ↓
2. Recibo: por cada factura USD → USD a cancelar + TC de cobro
   ├── valorEmisión = USD × TC emisión (saldo exacto en pesos si se cancela todo)
   ├── cobrado = valorEmisión × TC cobro / TC emisión
   ├── diferencia = cobrado − valorEmisión
   ├── amount (imputado) = valorEmisión si diferencia ≥ 0; cobrado si < 0
   └── Recibo.totalAmount = Σ amount + Σ diferencias positivas = pagos + retenciones (validado en servidor)
   ↓
3. Confirmar recibo (misma transacción)
   ├── diferencia > 0 → ND (misma letra/PV, una línea por alícuota, CONFIRMED + asiento, sin CAE)
   │                    + ReceiptItem del recibo por el total de la ND → ND PAID
   └── diferencia < 0 → NC + SalesCreditNoteApplication contra la factura → NC PAID, factura PAID
```

- Cálculos puros con tests: `commercial/shared/exchange-difference.ts`, `treasury/shared/receipt-totals.ts`.
- Generación: `commercial/shared/exchange-difference-document.ts` (server-only, recibe `tx`).
- Producto de la línea: servicio `DIF-CAMBIO` "Diferencia de cambio", creado por empresa si no existe.
- TC sugerido: `getUsdSellRate(fecha)` lee `ExchangeRate` (USD, sellRate, la fecha o la anterior).
- `requestCAE` acepta comprobantes CONFIRMED / PARTIAL_PAID / PAID e informa `CbtesAsoc` para ND y NC.
  Hoy no hay botón que lo llame: la ND/NC se genera sin CAE y el recibo avisa si la factura tampoco tiene.
- Fuera de alcance: facturar en DOL a ARCA, cuenta contable propia para diferencias de cambio
  (usa Ventas), otras monedas, compras.

### Presupuestos: Líneas a Consumo, Versiones y Pendientes al Facturar

- **Tipos de línea** (`QuoteLine.billingMode`): `FIXED` (cantidad vendida, ej. 12 meses de abono) y
  `CONSUMPTION` (a consumo, sin cantidad: `quantity = 0`, importes 0, no suma al total; solo descuento porcentual).
  Totales: `quotes/shared/quote-calculations.ts` (`computeQuoteAmounts`).
- **Vencimiento**: solo vencen los presupuestos `SENT`; uno `ACCEPTED` sigue facturable.
- **Facturar**: cada `SalesInvoiceLine` guarda `quoteLineId`. El formulario de factura muestra el panel
  *Pendiente de presupuestos aceptados* (`getCustomerPendingQuoteLines`) y el botón *Facturar* del presupuesto usa el
  mismo vínculo. Reglas puras en `commercial/shared/quote-invoicing.ts`:
  - pendiente = cantidad − facturado (a consumo: sin tope);
  - el descuento en importe de una línea fija se prorratea sobre lo acumulado (incluido lo ya facturado), así la suma
    de las facturas da exactamente el descuento; el global no pasa a la factura;
  - la línea debe ser de la misma empresa y cliente (otra empresa se informa como no encontrada), del mismo producto,
    de un presupuesto `ACCEPTED` en la moneda de la factura y no superar lo pendiente.
  - en el formulario, al cambiar la letra (A/C neto ↔ B IVA incluido) se re-precian las líneas de presupuesto que no
    se tocaron a mano, buscándolas por `quoteLineId` (`repriceQuoteLines`); al editar un borrador el neto se recupera
    del precio cargado (`quotePriceMemoFromLines`).
- **Conteo** (`commercial/shared/quote-invoicing.server.ts`): `createInvoice`/`updateInvoice` validan;
  `confirmInvoice` (solo facturas) vuelve a validar y suma `invoicedQty`; `cancelInvoice` de una factura confirmada lo
  resta. Al confirmar, un borrador guardado (`updatedAt`) antes de una `QuoteVersion` del presupuesto se rechaza
  hasta que se guarde de nuevo. Confirmar, anular y `createQuoteVersion` bloquean primero las filas de `quotes`
  (`lockQuotes`, `SELECT … FOR UPDATE` en orden de id) y recién después leen o cuentan, así no se intercalan.
  Estado del presupuesto: `ACCEPTED → COMPLETED` cuando no tiene líneas a consumo y todo está facturado;
  vuelve a `ACCEPTED` si se anula una factura, salvo que se haya finalizado a mano (`closedManually`).
  Facturas viejas sin `quoteLineId` no tocan presupuestos.
- **Versiones** (`quotes/versions/`): `createQuoteVersion` (ACCEPTED/COMPLETED, permiso `update`) guarda un
  `QuoteVersion` con el snapshot de líneas y totales, suma cantidad / cambia precio de líneas existentes, recalcula
  totales, `version + 1`, borra `closedManually` y deja `ACCEPTED` (o `COMPLETED` si no queda nada pendiente).
  `finalizeQuote` pasa un `ACCEPTED` a `COMPLETED` con `closedManually = true`. `getQuoteVersions` arma el historial.
- Futuro: precios con vigencia por fecha (desde/hasta la próxima actualización).

### Carga de Facturas de Compra desde Archivo (lectura con IA)

Permite crear una factura de compra **en borrador** subiendo un PDF o una foto. Ruta: `/dashboard/commercial/purchases/new?origen=archivo` (botón "Cargar desde archivo" en el listado y en "Nueva Factura"). La carga de facturas de **venta** está en la sección siguiente; la de extractos bancarios no existe todavía. Las piezas de lectura que no dependen del tipo de factura son compartidas entre compras y ventas (`commercial/shared/document-reading` y `commercial/shared/components/document-reading`).

**Disponibilidad:** la configuración es por empresa (`getCompanyDocumentAiConfig(companyId)`, pantalla *Empresa → Lectura con IA*). Sin configuración (o con clave no legible) el botón `DocumentFromFileButton` (`commercial/shared/components/document-reading`) aparece **deshabilitado**, con el enlace "Configurá la lectura con IA" para quien tiene `company.general.users` `update` (el resto ve "Pedile a un administrador que configure la lectura con IA."), y `?origen=archivo` muestra el formulario manual de siempre. Detalle en `docs/infrastructure/setup.md`.

**Flujo:**

```
Archivo (cliente: valida tipo/tamaño, reduce imágenes grandes)
   → readPurchaseInvoiceFile(formData)        [create/reading-actions.server.ts]
        checkPermission('commercial.purchases','create') → empresa activa → valida archivo
        → readInvoice() [shared/lib/document-ai] → busca duplicado
   → buildReading() [shared/reading-form.ts + from-reading.ts]  arma valores del formulario + marcas de revisión
   → _PurchaseInvoiceForm (archivo a la vista, avisos, "Revisá este dato")
   → createPurchaseInvoice (DRAFT) → attachPurchaseInvoiceFile (adjunta el original)
```

**Archivos:** PDF, JPG, PNG, WEBP, hasta 10 MB (`limits.ts`). El tipo se detecta por los primeros bytes en el servidor, no por la extensión.

**Qué recibe cada proveedor** (`prepare-file.server.ts`):

| Proveedor | Imagen | PDF con texto | PDF escaneado |
|-----------|--------|---------------|---------------|
| Claude (`anthropic`) | Sí, en base64 | Sí, el PDF completo | Sí |
| MiniMax (`minimax`) | Sí, en base64 | Se le envía el texto extraído con `unpdf` | **No**: error `SCANNED_PDF` (menos de 40 caracteres de texto) |

Un PDF dañado o con contraseña da `UNREADABLE_PDF`. Con Claude, una imagen de más de 10 MB en base64 (unos 7,5 MB de archivo) da `IMAGE_TOO_LARGE` sin enviarse. El archivo se envía a un servicio externo (Anthropic o MiniMax).

**Lectura (`extract.server.ts`):** salida estructurada validada con Zod (con MiniMax, antes de validar, `fillMissing` completa con `UNKNOWN` la condición fiscal del receptor si falta: `fillMissingRawInvoiceFields`); si no valida, un segundo intento con el mismo modelo; tope total de 120 s y 32.000 tokens de salida (razonamiento adaptativo incluido). Una respuesta cortada por largo (`max_tokens` o ventana de contexto) da `TOO_LONG`, sin reintentar. En producción Claude se llama siempre en `https://api.anthropic.com` (se ignora `ANTHROPIC_BASE_URL`). Nunca se prueba otro modelo o proveedor por cuenta propia: tras ciertos fallos (`SCANNED_PDF` con MiniMax, `REFUSED`) la action devuelve `alternative` y la pantalla pide **autorización expresa en un diálogo, cada vez**; recién ahí se reenvía con `alternative` (`anthropic` o `anthropic-backup`). Los logs guardan proveedor, modelo, tokens, duración y resultado; nunca el contenido del archivo ni las claves.

**Reglas al armar el formulario (`shared/from-reading.ts`):**
- Un dato no leído queda vacío y marcado ("Revisá este dato"); no bloquea el guardado.
- Proveedor: se busca por CUIT entre los activos; si no está, aviso y alta opcional (`supplier-actions.server.ts`, requiere `commercial.suppliers` create). Si el CUIT existe inactivo o bloqueado, se informa.
- `wrongCompany`: `ISSUED_BY_US` (corresponde a Ventas) u `OTHER_RECIPIENT` (otro CUIT).
- Duplicado: mismo CUIT del emisor + tipo + número en la empresa activa → aviso con enlace. El guardado se rechaza por el índice único. El punto de venta se normaliza con `normalizePointOfSale` (`shared/utils/point-of-sale.ts`) en todas las entradas (alta manual, lectura, importación de AFIP y saldos de apertura): `3`, `0003` y `00003` son la misma factura.
- Moneda extranjera: los importes se convierten a pesos con el tipo de cambio (leído o ingresado); sin tipo de cambio no hay líneas ni guardado. Al cambiarlo se reconstruyen líneas y percepciones.
- Percepciones IVA/IIBB/municipales → sección Percepciones; otros tributos → línea `NON_TAXED`; descuentos repartidos entre líneas gravadas (o todas en B/C).
- Jurisdicción de IIBB: se busca en `IIBB_JURISDICTIONS` sin importar acentos, mayúsculas ni prefijos como "Provincia de" (`matchIibbJurisdiction`); si no coincide, queda el texto leído.
- Nota de crédito con **todas** las líneas en negativo: líneas, percepciones y total se cargan en valor absoluto, con aviso. Con líneas positivas y negativas, las negativas son descuentos, como en una factura.
- Total: si el total calculado difiere del impreso en más de $1 (`total-check.ts`), diálogo de confirmación antes de guardar.
- Adjunto: si el guardado funciona pero falla el adjunto, la factura queda creada y se avisa que puede subirse desde el detalle.

**Precisión y costos:** todavía no se midieron con facturas reales (queda pendiente la prueba con claves y comprobantes reales): no se asumen cifras.

### Carga de Facturas de Venta desde Archivo (lectura con IA)

Permite crear una factura de venta **ya emitida** (con número, CAE y vencimiento del CAE) en **borrador** subiendo el PDF (ARCA/AFIP) o una foto. Ruta: `/dashboard/commercial/invoices/new?origen=archivo` (botón "Cargar desde archivo" en el listado y en "Nueva Factura"). Reutiliza el lector de compras (`shared/lib/document-ai/`, mismo prompt neutro, que además lee `recipient.taxCondition`; compras no la usa), con la misma disponibilidad, archivos aceptados (PDF/JPG/PNG/WEBP, 10 MB) y reglas de proveedor.

**Flujo:**

```
Archivo → readSalesInvoiceFile(formData)       [sales/invoices/create/reading-actions.server.ts]
     checkPermission('commercial.invoices','create') → readDocumentFile() [commercial/shared/document-reading] → busca duplicado
   → saleFormFromReading() [sales/invoices/shared/sale-from-reading.ts]  valores del formulario + bloqueos + avisos + marcas
   → _InvoiceForm en modo "ya emitida" (archivo a la vista, _SalesReadingNotices, "Revisá este dato")
   → createIssuedInvoice (DRAFT con número y CAE del archivo) [create/issued-actions.server.ts]
      (en borrador se corrige con updateIssuedInvoice)
   → attachSalesInvoiceFile (adjunta el original, carpeta facturas-venta)
```

**Acciones nuevas y permisos:**

| Acción | Archivo | Permiso |
|--------|---------|---------|
| `readSalesInvoiceFile` (leer) | `create/reading-actions.server.ts` | `commercial.invoices` `create` |
| `createIssuedInvoice` (guardar borrador emitido) | `create/issued-actions.server.ts` | `commercial.invoices` `create` |
| `updateIssuedInvoice` (corregir borrador emitido) | `create/issued-actions.server.ts` | `commercial.invoices` `update` |
| `attachSalesInvoiceFile` (adjuntar) | `create/reading-actions.server.ts` | `commercial.invoices` `create` |
| `createCustomerFromReading` (crear cliente) | `create/customer-actions.server.ts` | `commercial.clients` `create` |

Las acciones devuelven `ActionResult` con `UserFacingError` para los mensajes al usuario; la empresa sale de `getActiveCompanyId()`. El punto de venta no se crea desde la carga: el aviso enlaza a `/dashboard/commercial/points-of-sale`.

**Decisiones:**
1. **Ya emitida = tiene número del archivo.** Número, punto de venta, tipo y CAE se cargan del archivo y se pueden corregir antes de guardar. Mientras siga en borrador, al editarla se pueden corregir número, punto de venta, tipo, CAE y vencimiento (`updateIssuedInvoice`, que repite los controles de la carga; el duplicado excluye a la propia factura y un P2002 da el mismo aviso). Al confirmarla quedan fijos. `updateInvoice` rechaza las facturas con CAE. (cambiada el 2026-12-22 a pedido del usuario)
2. **La letra no se valida contra la condición fiscal actual del cliente** al guardar una emitida (AFIP ya la aceptó). En la carga manual se sigue validando.
3. **Punto de venta con `afipEnabled`:** CAE y vencimiento obligatorios. Sin AFIP son opcionales; si hay CAE debe tener 14 dígitos y va con su vencimiento.
4. **Total impreso** (`issued-invoice.ts`): en pesos, una diferencia de hasta $1 se absorbe en el neto de la línea de mayor importe para guardar el total impreso; más de $1 exige confirmar (como compras). En dólares no se ajusta, solo se compara.
5. **Editar un borrador emitido** recalcula con la misma regla, usando el total guardado como impreso (`printedTotal: Number(invoice.total)`; ARS ≤ $1 se absorbe). (cambiada el 2026-12-22 a pedido del usuario)
6. **Factura B:** el precio impreso ya incluye IVA; la alícuota sale del producto elegido o, si no hay, 21, y la línea queda marcada.
7. **Bloquean el guardado desde archivo** (con el motivo a la vista): percepciones, importes no gravados o exentos, recibos, letras M y E (`ReadInvoice.letter`; no tienen `VoucherType`) y monedas que no sean ARS/USD. El aviso ofrece "Cargar a mano con el archivo" (por si el bloqueo salió de un dato mal leído): misma carga a mano que tras un error, con el archivo adjunto y sin marcas ni avisos de la lectura.
8. **Cliente:** se busca por CUIT comparando solo dígitos; si no existe, "Crear cliente" (nombre, CUIT y condición fiscal editables; si ya existe devuelve el existente). Consumidor final sin CUIT: se elige o crea uno a mano, no se inventa un cliente genérico.
9. **Emisor distinto de la empresa:** aviso, no bloquea. **Receptor = la empresa:** aviso "corresponde a Compras" con enlace a la carga de compras.

**Otras reglas:**
- Duplicado: mismo punto de venta + tipo + número; el aviso enlaza a la factura existente y el guardado se rechaza. `single-save.ts` solo evita el doble clic; dos guardados simultáneos los frena el índice único de la base (punto de venta + tipo + número), y `createIssuedInvoice` y `updateIssuedInvoice` traducen su P2002 al mismo aviso (la corrección excluye a la propia factura del control de duplicado). `3`, `0003` y `00003` son el mismo punto de venta.
- En dólares el tipo de cambio sale del archivo; no se precarga la cotización del día. Un dato no leído queda vacío y marcado, nunca se estima.
- Nota de crédito impresa con importes negativos: se carga en positivo, con aviso. Los renglones negativos (descuentos) se suman como descuento general. Bonificación de una línea: si cantidad × precio supera el subtotal impreso (más que el redondeo del precio a centavos), la diferencia va a `discountAmount` de la línea; si es menor, el precio sale de subtotal ÷ cantidad. En los dos casos la línea queda marcada.
- CAE leído sin vencimiento: el vencimiento queda vacío y el CAE marcado. Una nota de crédito/débito con `originalInvoiceId` se guarda solo si esa factura es de la empresa activa y del mismo cliente. Las líneas sin producto se completan con "Aplicar a las líneas sin producto".
- "Cargar a mano" (tras un error de lectura) deja el archivo a la vista y lo adjunta igual al guardar. Si falla solo el adjunto, la factura queda creada y se avisa.
- "Cargar a mano" de la pantalla para subir el archivo (`manualWithoutFile` de `_DocumentFromFile`) abre el modo ya emitida sin archivo (número, CAE y vencimiento a completar), nunca el formulario de emisión, que asignaría el próximo número. En compras sigue siendo un enlace a la carga manual (`manualUrl`).
- **Nunca se lee con otro modelo o proveedor que el configurado sin autorización expresa del usuario en pantalla, cada vez** (ver compras: `alternative` + diálogo).
- Confirmar la factura **no cambia**: descuenta stock y genera el asiento como cualquier factura (sin pedir CAE). Si la mercadería ya salió con un remito no vinculado, revisar el stock.
- Logs: ids, proveedor, modelo, tokens, duración y resultado; nunca contenido del archivo, claves, importes ni datos del cliente.

### Facturación Parcial de OC

```
OC con 3 líneas:
  Línea A: qty=100, invoicedQty=0
  Línea B: qty=50,  invoicedQty=0
  Línea C: qty=200, invoicedQty=0

→ Factura #1 (parcial): Línea A: 60, Línea B: 50
  OC.invoicingStatus = PARTIALLY_INVOICED
  Línea A: invoicedQty=60 (pendiente: 40)
  Línea B: invoicedQty=50 (completada)

→ Factura #2 (resto): Línea A: 40, Línea C: 200
  OC.invoicingStatus = FULLY_INVOICED
  Todas las líneas completadas
```

---

## Efectos Secundarios por Entidad

### Confirmar Factura de Compra

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| Stock +qty | Si NO hay remitos confirmados Y no es ND | Incrementa stock en depósito principal |
| Stock -qty | Si es NC | Decrementa stock (devolución al proveedor) |
| OC.invoicedQty | Si está linkeada a OC | Incrementa `invoicedQty` en líneas de OC |
| OC.invoicingStatus | Si está linkeada a OC | Recalcula: NOT_INVOICED / PARTIALLY / FULLY |
| Asiento Contable | Siempre | Dr: Compras + IVA CF → Cr: Ctas por Pagar |
| Auto-compensación NC | Si es NC | Aplica NC contra facturas pendientes |

### Cancelar Factura de Compra

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| Stock +qty | Si era una NC CONFIRMED | Revierte la devolución (ADJUSTMENT). Las facturas no mueven stock: lo hace el remito de recepción |
| OC.invoicedQty | Si está linkeada a OC | Decrementa `invoicedQty` |
| OC.invoicingStatus | Si está linkeada a OC | Recalcula status |
| Asiento Contable | Si tiene `journalEntryId` | DRAFT → se elimina. POSTED → contraasiento fechado hoy (`reverseJournalEntryForDocument`) |
| Validación | Siempre | No permite si PAID o PARTIAL_PAID |

### Confirmar Remito de Recepción

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| Stock +qty | Siempre (productos con stock) | Incrementa en depósito del remito |
| StockMovement | Siempre | Crea movimiento tipo PURCHASE |
| OC.receivedQty | Si linkeado a OC | Incrementa `receivedQty` en líneas |
| OC.status | Si linkeado a OC | APPROVED → PARTIALLY_RECEIVED → COMPLETED |

### Confirmar Factura de Venta

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| Stock -qty | Si no es ND ni NC | Decrementa stock del depósito principal. Descuenta sólo lo que no se entregó con los remitos facturados (`quantitiesToDiscount`) |
| Stock +qty | Si es NC | Restaura stock (devolución del cliente) |
| Asiento Contable | Siempre | Dr: Ctas por Cobrar → Cr: Ventas + IVA DF |
| Auto-compensación NC | Si es NC | Aplica NC contra facturas pendientes |
| Presupuesto +invoicedQty | Si es factura con líneas `quoteLineId` | Revalida pendiente y estado; recalcula estado del presupuesto |

### Anular Factura de Venta

`cancelInvoice(id)` — también para NC y ND.

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| Validación | Siempre | No permite si tiene recibos confirmados: primero hay que anularlos |
| Stock | Si estaba confirmada | Revierte sus movimientos `sales_invoice` con el signo contrario (`netMovementReversals`). Al anular una NC verifica que haya stock |
| Asiento Contable | Si tiene `journalEntryId` | DRAFT → se elimina. POSTED → contraasiento fechado hoy (`reverseJournalEntryForDocument`) |
| NC aplicadas | Si compensa o fue compensada | Borra las `SalesCreditNoteApplication` y recalcula el estado de la otra parte (`releaseCreditNoteApplications`) |
| Remitos facturados | Si la factura salió de remitos | Vuelven a ACCEPTED sin factura asociada |
| Presupuesto -invoicedQty | Si tiene líneas `quoteLineId` | Devuelve lo facturado |

### Anular Gasto

`cancelExpense(id)` — sólo DRAFT o CONFIRMED sin órdenes de pago confirmadas. Revierte el asiento igual que las facturas.

### Rechazar o Anular Cheque Depositado

`rejectCheck` y `voidCheck` eliminan el `BankMovement` del depósito y descuentan su importe del saldo de la cuenta
(`revertCheckDeposit`).

### Confirmar Recibo de Cobro

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| SalesInvoice.status | Siempre | Actualiza a PAID / PARTIAL_PAID |
| CashMovement (INCOME) | Si pago en efectivo | Crea movimiento, incrementa expectedBalance |
| BankMovement (DEPOSIT) | Si pago por transferencia | Crea movimiento, incrementa balance bancario |
| Check (THIRD_PARTY) | Si pago con cheque | Crea cheque en estado PORTFOLIO |
| Asiento Contable | Siempre | Dr: Caja/Banco + Ret. Sufridas → Cr: Ctas por Cobrar |
| ND por diferencia de cambio | Ítem USD con diferencia > 0 | Crea ND CONFIRMED con asiento, la cobra en el mismo recibo (ReceiptItem), ND → PAID |
| NC por diferencia de cambio | Ítem USD con diferencia < 0 | Crea NC CONFIRMED con asiento, la imputa a la factura (SalesCreditNoteApplication), NC → PAID |

### Anular Recibo de Cobro

`cancelReceipt(receiptId)` — permiso `commercial.treasury.receipts` / `approve`. Solo recibos `CONFIRMED`.
Es la vía para corregir un recibo confirmado (no hay edición): anular y cargar uno nuevo.

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| Receipt.status | Siempre | Pasa a CANCELLED (queda como rastro) |
| CashMovement (EXPENSE) | Si el pago tenía caja | Contramovimiento en la sesión **abierta** de la caja, decrementa expectedBalance. Sin sesión abierta → error |
| BankMovement (WITHDRAWAL) | Por cada DEPOSIT del recibo | Contramovimiento con `receiptId`, decrementa balance bancario. **Excepción:** un movimiento que el recibo había tomado (`ReceiptPayment.bankMovementId`) se libera sin contramovimiento y vuelve a "Falta recibo" |
| Check.status | Cheques en PORTFOLIO | Pasan a VOIDED. Si alguno está depositado/endosado/etc. → error, se revierte primero desde Cheques |
| Asiento Contable | Si tiene `journalEntryId` | DRAFT → se elimina. POSTED → contraasiento fechado hoy (`reverseJournalEntryForDocument`), original queda REVERSED |
| SalesInvoice.status | Por cada factura del recibo | Recalcula con recibos CONFIRMED + NC aplicadas: PAID / PARTIAL_PAID / CONFIRMED |
| ND/NC por diferencia de cambio | Si el recibo las generó | Con CAE → error, no se anula. Sin CAE → se quita la aplicación de la NC, contraasiento y pasan a CANCELLED |

Los cálculos de "cobrado" por factura excluyen recibos `CANCELLED` (pendientes de cobro, cashflow,
dashboard, detalle y PDF de facturas, PDF de recibo). Al confirmar un recibo, el estado de la factura
se calcula solo con recibos `CONFIRMED`.

### Resumen Bancario y Pagos/Cobros desde Movimientos (Tesorería)

Spec: `docs/superpowers/specs/2026-12-22-resumen-bancario-y-pagos-desde-movimientos-design.md`. Solo cuentas **ARS**.

- **Cargar resumen** (detalle de cuenta): lee el archivo con la configuración de IA de la empresa, **una hoja por vez** (máx. 8; una imagen = 1), con reintento por hoja. Otro modelo/proveedor solo con autorización en pantalla (vale para las hojas restantes de ese resumen). Se unen las hojas, se controlan los saldos y se cruza contra los movimientos: mismo importe y sentido, ±5 días (`MATCH_WINDOW_DAYS`), uno a uno, gana la fecha más cercana, la referencia desempata, empate → elige el usuario.
- **Estados del renglón:** Ya registrado (concilia y vincula al resumen, sin cambiar saldo), Nuevo (crea conciliado; con cuenta contable genera asiento propio), `{n} posibles: elegir` (cuenta las opciones libres; sin ninguna se muestra y se trata como "Ya cargado en otro resumen"), Ya cargado en otro resumen (se omite), débito de cheque propio (movimiento `DEBIT`, cheque a `CASHED`, sin asiento nuevo), fecha/importe ilegible (no se aplica). Un renglón cuyos únicos candidatos quedaron retenidos por otro renglón ambiguo también es ambiguo entre esos (no se crea como nuevo: duplicaría el movimiento). El destino "Orden de pago"/"Recibo" se filtra por tipo con la misma regla que valida el servidor (`documentDestinationAllowed` en `bank-statements/lib/destination.ts`). Un error de un renglón al aplicar (período cerrado, cuenta no imputable) lleva la fecha y descripción del renglón.
- **Aplicar:** una transacción que revalida el cruce; si los movimientos cambiaron → "Los movimientos de la cuenta cambiaron mientras revisabas. Actualizá el resumen." y no aplica nada. El control de saldos se hace en el servidor sobre todo el resumen y pide confirmar solo si no cierran. Aplicar el mismo archivo dos veces se rechaza.
- **Generar OP / recibo desde un movimiento:** movimiento libre (ARS, sin `paymentOrderId`/`receiptId`, sin cheque, sin reserva de borrador ajeno, que no sea transferencia entre cuentas propias: `internalTransfer`, "Es una transferencia entre cuentas propias"). Egresos `WITHDRAWAL`/`TRANSFER_OUT`/`DEBIT` → OP; ingresos `DEPOSIT`/`TRANSFER_IN` → recibo. El pago es una transferencia con `bankMovementId` (único) en `PaymentOrderPayment`/`ReceiptPayment`.
- **Al tomar el movimiento** su asiento propio se revierte: contabilizado → contraasiento con la **fecha del movimiento**; borrador → se elimina; período cerrado (`lockedUntilDate` ≥ fecha) → no confirma.
- **Confirmar normal:** se ofrece un movimiento libre coincidente (misma cuenta e importe, ±5 días), sin opción preseleccionada; "Crear un movimiento nuevo" mantiene el comportamiento anterior.
- **Asignar cuenta contable:** cualquier movimiento libre en pesos (también comisiones, intereses, débitos); no disponible en cheques, vinculados a documento, reservados por un borrador, transferencias entre cuentas propias o con asiento propio (`journalEntryId`). Las listas de cuentas (movimiento manual, resumen, asignar cuenta) traen solo cuentas activas e imputables (`isLeaf`), y `createJournalEntryForBankMovement` rechaza otra: "La cuenta {código} {nombre} no es imputable". El asiento propio no se crea en período cerrado: "El período está cerrado hasta el DD/MM/YYYY: no se puede generar el asiento del movimiento" (movimiento manual, asignar cuenta o renglón del resumen con cuenta).
- **Anular recibo:** libera el movimiento tomado (vuelve a "Falta recibo") sin contramovimiento; los movimientos que el recibo creó siguen generando contramovimiento.
- **Desvincular documento** (`unlinkBankMovementFromDocument`) no se permite en un movimiento tomado por una forma de pago (`bankMovementId`): "Este movimiento lo usa el recibo R-…: anulá el recibo para liberarlo" / "Este movimiento lo usa la orden de pago OP-…: no se puede desvincular". Solo se desvinculan los vinculados a mano.
- **Confirmar OP / recibo** (`confirmPaymentOrder`, `confirmReceipt`) devuelven `ActionResult` (`{ ok, error }`): en producción Next oculta el mensaje de lo que lanza una server action, y los motivos del rechazo (movimiento tomado, cambiado o con asiento de período cerrado, caja sin sesión, etc.) son `UserFacingError`.
- **Transferencias entre cuentas propias** (`createBankTransfer`, banco→banco y banco→caja): sus movimientos llevan `internalTransfer = true`; el asiento de la transferencia no se enlaza (es uno para las dos patas). El cruce del resumen sí las encuentra (Ya registrado).
- **Importar Excel** de movimientos ahora exige permiso `create`.

### Confirmar Orden de Pago

| Efecto | Condición | Detalle |
|--------|-----------|---------|
| PurchaseInvoice.status | Si tiene facturas | Actualiza a PAID / PARTIAL_PAID |
| Expense.status | Si tiene gastos | Actualiza a PAID / PARTIAL_PAID |
| CashMovement (EXPENSE) | Si pago en efectivo | Crea movimiento, decrementa expectedBalance |
| BankMovement (WITHDRAWAL) | Si pago por transferencia | Crea movimiento, decrementa balance bancario |
| Check (OWN) | Si pago con cheque | Crea cheque propio estado DELIVERED |
| Asiento Contable | Siempre | Dr: Ctas por Pagar → Cr: Caja/Banco + Ret. Emitidas |

---

## Impacto en Stock

`StockMovement.quantity` se guarda **con signo**: positiva si entra mercadería, negativa si sale. La suma de los
movimientos de un producto en un depósito es siempre su `WarehouseStock.quantity`.

### Resumen por Tipo de Comprobante

| Acción | Factura Regular | Nota de Crédito | Nota de Débito |
|--------|----------------|-----------------|----------------|
| **Confirmar Venta** | Stock -qty (SALE) | Stock +qty (RETURN) | Sin impacto |
| **Cancelar Venta** | Stock +qty (ADJUSTMENT) | Stock -qty (ADJUSTMENT) | Sin impacto |
| **Confirmar Compra** | Stock +qty (PURCHASE)* | Stock -qty (RETURN) | Sin impacto |
| **Cancelar Compra** | Stock -qty (ADJUSTMENT) | Stock +qty (ADJUSTMENT) | Sin impacto |

*\* Solo si NO existen remitos de recepción confirmados. Si hay remitos, el stock ya fue gestionado por ellos.*

### Depósito utilizado

- **Compras**: Depósito principal (type === MAIN)
- **Ventas**: Depósito principal (type === MAIN)
- **Remitos**: Depósito especificado en el remito
- **Ajustes/Transferencias**: Depósitos seleccionados por el usuario

---

## Cuenta Corriente

### Cuenta Corriente de Cliente

**Facturas mostradas:** status = CONFIRMED, PAID, PARTIAL_PAID

**Cálculo de saldo por factura (regular):**
```
total_cobrado = SUM(receipts.amount) + SUM(nc_aplicadas.amount)
saldo = total - total_cobrado
```

**Cálculo de saldo por NC:**
```
nc_aplicada = SUM(aplicaciones_desde_esta_nc.amount)
saldo = -(total - nc_aplicada)   // Negativo = crédito disponible
```

**Métricas resumen:**
```
Total Facturado = SUM(facturas regulares + ND)
Total Cobrado   = SUM(cobros sobre facturas regulares + ND)
Saldo Total     = Total Facturado - Total Cobrado
```

### Cuenta Corriente de Proveedor

**Facturas mostradas:** status = CONFIRMED, PAID, PARTIAL_PAID

**Cálculo de saldo por factura (regular):**
```
total_pagado = SUM(payment_orders.amount) + SUM(nc_aplicadas.amount)
saldo = total - total_pagado
```

**Métricas resumen:**
```
Total Facturado = SUM(facturas regulares + ND)
Total Pagado    = SUM(pagos sobre facturas regulares + ND)
Saldo Total     = Total Facturado - Total Pagado
```

---

## Compensación Automática de NC

Cuando una **Nota de Crédito** se confirma, se ejecuta auto-compensación:

1. Obtiene todas las facturas/ND pendientes del mismo cliente/proveedor (CONFIRMED o PARTIAL_PAID)
2. Calcula pendiente por factura:
   ```
   pendiente = total - cobrado/pagado - nc_aplicadas_explícitas - nc_aplicadas_fallback
   ```
3. Ordena FIFO (más antigua primero), prioriza factura original si está linkeada vía `originalInvoiceId`
4. Aplica NC secuencialmente:
   - Crea registro `SalesCreditNoteApplication` / `PurchaseCreditNoteApplication`
   - Actualiza factura: PARTIAL_PAID o PAID
   - Decrementa saldo restante de NC
5. Marca NC como: PAID (si totalmente aplicada) o PARTIAL_PAID

---

## Integración Contable

**Archivo:** `src/modules/accounting/features/integrations/commercial/index.ts`

Cada documento comercial confirmado genera un asiento contable automático:

| Documento | Debe | Haber |
|-----------|------|-------|
| Factura Venta | Ctas por Cobrar | Ventas + IVA Débito |
| NC Venta | Ventas + IVA Débito | Ctas por Cobrar |
| Factura Compra | Compras + IVA Crédito | Ctas por Pagar |
| NC Compra | Ctas por Pagar | Compras + IVA Crédito |
| Recibo | Caja/Banco + Ret. Sufridas | Ctas por Cobrar |
| Orden de Pago | Ctas por Pagar | Caja/Banco + Ret. Emitidas |
| Gasto | Gastos Operativos | Ctas por Pagar |
| Mov. Bancario Manual | Según tipo (DEPOSIT/WITHDRAWAL) | Contraparte seleccionada |

**Mapeos de cuentas** (configurados en AccountingSettings):
- `receivablesAccount`: Cuentas por Cobrar
- `payablesAccount`: Cuentas por Pagar
- `defaultCashAccount`: Cuenta de Caja
- `defaultBankAccount`: Cuenta de Banco
- Cuentas de retenciones (emitidas y sufridas)

**Comportamiento ante errores**: La creación del asiento contable es **no-bloqueante**. Si falla o no están configuradas las cuentas, logea warning pero la operación comercial continúa.

---

## Retenciones

Tanto Recibos como Órdenes de Pago soportan retenciones impositivas:

| Campo | Tipo | Descripción |
|-------|------|-------------|
| taxType | GANANCIAS / IVA / IIBB / SUSS | Tipo de impuesto |
| rate | Decimal | Porcentaje |
| amount | Decimal | Monto retenido |
| certificateNumber | String? | Número de certificado |

**En Recibos** (Retenciones Sufridas - Crédito Fiscal):
- El cliente retiene al cobrar
- Reduce el monto efectivo de cobro
- Genera débito en cuenta de retenciones sufridas

**En Órdenes de Pago** (Retenciones Emitidas):
- La empresa retiene al pagar al proveedor
- Reduce el monto efectivo del pago
- Genera crédito en cuenta de retenciones emitidas

---

## Reglas de Validación

### Orden de Compra
- Solo editar si status = DRAFT
- Solo cancelar si status != COMPLETED / CANCELLED
- Cuotas: sum(monto) == total de la OC
- Mínimo 2 cuotas si se usan

### Factura de Compra
- No duplicar fullNumber por proveedor **y tipo de comprobante** (índice único `companyId, supplierId, voucherType, fullNumber`: una NC puede repetir el número de una factura)
- Solo editar si DRAFT
- No cancelar si PAID o PARTIAL_PAID
- Si tiene remitos confirmados, stock ya manejado
- Requiere depósito principal activo para stock
- Al vincular con OC: no puede exceder cantidad pendiente por línea

### Factura de Venta
- voucherType válido según reglas AFIP (matriz emisor/receptor)
- Punto de venta autorizado AFIP (si habilitado)
- Solo editar si DRAFT
- No anular si tiene recibos confirmados

### Recibo / Orden de Pago
- Requiere sesión de caja ABIERTA si paga en efectivo
- Medios de pago deben tener campos requeridos (bankAccountId, cashRegisterId)
- totalAmount == sum(items)
- sum(payments) + sum(withholdings) == totalAmount

### Stock
- Ajustes EXIT/LOSS: verificar stock suficiente
- Transferencias: verificar stock en depósito origen
- availableQty = quantity - reservedQty

---

## Tabla Resumen de Efectos

| Evento | Stock | Factura Status | OC Status | OC InvoicingStatus | Banco/Caja | Asiento |
|--------|-------|----------------|-----------|-------------------|------------|---------|
| Confirmar FC Compra | +qty* | CONFIRMED | — | PARTIALLY/FULLY | — | Si |
| Cancelar FC Compra | — | CANCELLED | — | Recalcula | — | Contraasiento |
| Confirmar NC Compra | -qty | CONFIRMED | — | — | — | Si |
| Confirmar ND Compra | — | CONFIRMED | — | — | — | Si |
| Confirmar Remito | +qty | — | PARTIALLY/COMPLETED | — | — | — |
| Confirmar FC Venta | -qty | CONFIRMED | — | — | — | Si |
| Anular FC Venta | +qty | CANCELLED | — | — | — | Contraasiento |
| Anular NC Venta | -qty | CANCELLED | — | — | — | Contraasiento |
| Anular Gasto | — | CANCELLED | — | — | — | Contraasiento |
| Rechazar Cheque | — | — | — | — | -balance | — |
| Confirmar NC Venta | +qty | CONFIRMED | — | — | — | Si |
| Confirmar ND Venta | — | CONFIRMED | — | — | — | Si |
| Confirmar Recibo | — | PAID/PARTIAL | — | — | +balance | Si |
| Anular Recibo | — | Recalcula | — | — | -balance | Contraasiento |
| Confirmar OP | — | PAID/PARTIAL | — | — | -balance | Si |

*\* Solo si no hay remitos confirmados*

---

## Archivos Clave

### Server Actions

| Feature | Path |
|---------|------|
| Órdenes de Compra | `modules/commercial/features/purchases/features/purchase-orders/list/actions.server.ts` |
| Facturas de Compra | `modules/commercial/features/purchases/features/invoices/list/actions.server.ts` |
| Remitos de Recepción | `modules/commercial/features/purchases/features/receiving-notes/list/actions.server.ts` |
| Facturas de Venta | `modules/commercial/features/sales/features/invoices/list/actions.server.ts` |
| Recibos de Cobro | `modules/commercial/features/treasury/features/receipts/actions.server.ts` |
| Órdenes de Pago | `modules/commercial/features/treasury/features/payment-orders/actions.server.ts` |
| Movimientos Bancarios | `modules/commercial/features/treasury/features/bank-movements/actions.server.ts` |
| Sesiones de Caja | `modules/commercial/features/treasury/features/sessions/actions.server.ts` |
| Movimientos de Stock | `modules/commercial/features/warehouses/features/movements/actions.server.ts` |
| CC Cliente | `modules/commercial/features/clients/detail/actions.server.ts` |
| Documentos de Cliente | `modules/commercial/features/clients/detail/attachment-actions.server.ts` |
| Presupuestos | `modules/commercial/features/quotes/list/actions.server.ts` |
| Adjuntos de Presupuesto | `modules/commercial/features/quotes/detail/attachment-actions.server.ts` |
| CC Proveedor | `modules/commercial/features/suppliers/features/detail/actions.server.ts` |

### Integración Contable

| Feature | Path |
|---------|------|
| Generación de asientos | `modules/accounting/features/integrations/commercial/index.ts` |

### Validators y Tipos

| Feature | Path |
|---------|------|
| Facturas Compra | `modules/commercial/features/purchases/features/invoices/shared/validators.ts` |
| Lectura de facturas con IA (lógica) | `shared/lib/document-ai/` (`config.server.ts`, `prepare-file.server.ts`, `extract.server.ts`, `read-invoice.server.ts`, `invoice-schema.ts`) |
| Carga de factura de compra desde archivo | `modules/commercial/features/purchases/features/invoices/create/` (`reading-actions.server.ts`, `supplier-actions.server.ts`, `components/_PurchaseInvoiceFromFile.tsx`) y `invoices/shared/` (`from-reading.ts`, `reading-form.ts`, `reading-review.ts`, `total-check.ts`) |
| Carga de factura de venta desde archivo | `modules/commercial/features/sales/features/invoices/create/` (`reading-actions.server.ts`, `issued-actions.server.ts`, `customer-actions.server.ts`, `components/_SalesInvoiceFromFile.tsx`, `_SalesReadingNotices.tsx`, `_IssuedVoucherFields.tsx`, `_SalesPrintedTotal.tsx`) y `invoices/shared/` (`sale-from-reading.ts`, `sale-reading-review.ts`, `issued-invoice.ts`) |
| Lectura compartida compras/ventas | `modules/commercial/shared/document-reading/` y `modules/commercial/shared/components/document-reading/` |
| Facturas Venta | `modules/commercial/features/sales/features/invoices/shared/validators.ts` |
| OC | `modules/commercial/features/purchases/features/purchase-orders/shared/validators.ts` |
| Tesorería | `modules/commercial/features/treasury/shared/validators.ts` |
| Tipos Tesorería | `modules/commercial/features/treasury/shared/types.ts` |

### Utilidades Compartidas

| Archivo | Descripción |
|---------|-------------|
| `modules/commercial/shared/voucher-utils.ts` | `isCreditNote()`, `isDebitNote()`, constantes de tipos |
| `modules/commercial/shared/credit-note-compensation.ts` | Auto-compensación FIFO de NC contra facturas abiertas |
| `modules/commercial/shared/components/_DocumentAttachment.tsx` | UI de adjuntos |

### Reportes

| Reporte | Ruta |
|---------|------|
| Reporte de Ventas | `/commercial/reports` |
| Reporte de Compras | `/commercial/purchase-reports` |
| Informes Impositivos (Libro IVA y Posición Fiscal) | `/commercial/reports/tax` |

Todos los reportes de ventas, compras e impositivos incluyen solo comprobantes `CONFIRMED`, `PAID` y `PARTIAL_PAID` (nunca borradores ni anulados). Las notas de crédito se guardan en positivo: se listan en negativo y restan de los totales con `signedVoucherAmount()` (`shared/utils/share.ts`). Es el mismo criterio que la Posición Mensual de IVA de Contabilidad.

Los reportes por cliente y por proveedor muestran la columna "Participación" y una torta de participación (`shared/components/common/_SharePieChart.tsx`).
