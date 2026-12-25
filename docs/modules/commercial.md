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
| Seguimiento | `/company/commercial/followup` | Pendientes de leads y clientes (ver [CRM / Seguimiento](#crm--seguimiento)) |
| Oportunidades | `/company/commercial/opportunities` | Tablero por etapas y panel lateral |
| Reportes Comerciales | `/company/commercial/crm-reports` | Indicadores de acción, seguimiento y resultados (grupo Reportes del sidebar) |
| Secuencias de seguimiento | `/company/crm-sequences` | Configuración → Comercial |
| Abonos | `/company/commercial/clients/[id]?tab=subscriptions` | Pestaña de la ficha del cliente |

**Oportunidad en el seguimiento y los presupuestos (Fase 2):** actividades, compromisos, correos y presupuestos aceptan un `opportunityId` opcional, validado con `assertOpportunityOwner` (misma empresa y mismo lead o cliente). El compromiso creado desde una actividad hereda su oportunidad; el seguimiento de `markEmailSent` y los eventos de correo, compromiso y presupuesto (incluido el vencimiento) llevan la del registro. Al pasar un presupuesto a Enviado, `advanceOnQuoteSent` (dentro de la misma transacción) mueve la oportunidad de Contacto a Presupuesto enviado, sin retroceder. `duplicateQuote` copia la oportunidad y la conversión de lead a cliente traspasa también las oportunidades.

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
│       ├── arca/features/settings/ # Config. ARCA: CSR, certificados, activación, prueba de conexión (permiso commercial.arca)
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
- Lo mismo vale para las facturas de venta (`invoices/list/actions.server.ts`): `createInvoice`, `updateInvoice` y
  `cancelInvoice` devuelven `ActionResult<{ id }>`, y `confirmInvoice` devuelve `{ success: false, error }` con el
  mensaje real (tipo de comprobante no permitido, punto de venta inactivo, stock insuficiente, etc.). Un error
  inesperado se registra con el logger y el usuario ve un mensaje genérico, nunca el detalle interno.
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
├── roundingAdjustment          # Decimal(15,2), default 0: ajuste por redondeo (±$1)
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
├── roundingAdjustment          # Decimal(15,2), default 0: ajuste por redondeo (±$1)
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

**Disponibilidad:** la configuración es por empresa (`getCompanyDocumentAiConfig(companyId)`, pantalla *Configuración → Administración → Lectura con IA*). Sin configuración (o con clave no legible) el botón `DocumentFromFileButton` (`commercial/shared/components/document-reading`) aparece **deshabilitado**, con el enlace "Configurá la lectura con IA" para quien tiene `company.general.users` `update` (el resto ve "Pedile a un administrador que configure la lectura con IA."), y `?origen=archivo` muestra el formulario manual de siempre. Detalle en `docs/infrastructure/setup.md`.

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
| Grok (`xai`) | Sí, en base64 | Texto extraído con `unpdf` | **No**: `SCANNED_PDF` |
| DeepSeek (`deepseek`) | Sí, en base64, salvo `deepseek-v4-pro`, que da `MODEL_NO_IMAGES` | Texto extraído con `unpdf` | **No**: `SCANNED_PDF` |

Un PDF dañado o con contraseña da `UNREADABLE_PDF`. Con Claude, una imagen de más de 10 MB en base64 (unos 7,5 MB de archivo) da `IMAGE_TOO_LARGE` sin enviarse. El archivo se envía a un servicio externo (Anthropic, MiniMax, xAI o DeepSeek). Grok se llama por la Responses API de xAI con `store: false` (`extract-xai.server.ts`); DeepSeek por su API compatible con Anthropic.

**Lectura (`extract.server.ts`):** salida estructurada validada con Zod (con los proveedores que responden por herramienta o JSON —MiniMax, DeepSeek y Grok—, antes de validar, `fillMissing` completa con `UNKNOWN` la condición fiscal del receptor si falta: `fillMissingRawInvoiceFields`); si no valida, un segundo intento con el mismo modelo; tope total de 120 s y 32.000 tokens de salida (razonamiento adaptativo incluido). Una respuesta cortada por largo (`max_tokens` o ventana de contexto) da `TOO_LONG`, sin reintentar. En producción Claude se llama siempre en `https://api.anthropic.com` (se ignora `ANTHROPIC_BASE_URL`). Nunca se prueba otro modelo o proveedor por cuenta propia: tras ciertos fallos (`SCANNED_PDF` con cualquier proveedor que recibe texto, `MODEL_NO_IMAGES`, `REFUSED`) la action devuelve `alternative` y la pantalla pide **autorización expresa en un diálogo, cada vez**; recién ahí se reenvía con `alternative` (`anthropic` o `anthropic-backup`). Los logs guardan proveedor, modelo, tokens, duración y resultado; nunca el contenido del archivo ni las claves.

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

### Facturación Electrónica ARCA (WSFE)

Integración con los web services de ARCA (ex AFIP) para autorizar comprobantes de venta (CAE) desde la app. Corre sobre `afip.ts` (WSAA + WSFE + padrón).

**Código:** `src/shared/lib/arca/` (cliente, cifrado, mapeo a WSFE, QR, padrón), `modules/commercial/features/arca/features/settings/` (pantalla), `sales/features/invoices/shared/` (`arca-authorization.server.ts`, `draft-numbering.ts`, `arca-status.ts`), `clients/shared/padron.server.ts`, `leads/shared/padron.server.ts`, `shared/padron/` y `modules/commercial/shared/exchange-difference-document.ts`.

#### Credenciales y configuración

- Tabla `arca_credentials`: una fila por empresa y ambiente (`@@unique([companyId, environment])`) y **una sola activa por empresa** (índice único parcial `arca_credentials_one_active` sobre `company_id WHERE is_active`, creado en la migración). `certificate` es nullable: null = CSR generado, esperando el `.crt`.
- El certificado y la clave privada se guardan **cifrados con AES-256-GCM** (formato `iv(12) + tag(16) + datos`, `shared/lib/arca/crypto.ts`). La clave sale de la variable de entorno **`ARCA_ENCRYPTION_KEY`**: 64 caracteres hexadecimales. Generarla con `openssl rand -hex 32`. **Debe estar cargada en producción antes de usar la pantalla**; si falta o es inválida, las operaciones fallan con `ArcaEncryptionKeyError`. **Si se pierde, las claves guardadas quedan ilegibles** (hay que volver a generar el CSR y el certificado): resguardarla fuera de la base de datos.
- Los tickets de acceso (TA) de WSAA se cachean **por fila de credencial**: `token/sign/tokenExpiry` para `wsfe` y `padronToken/padronSign/padronTokenExpiry` para `ws_sr_constancia_inscripcion` (WSAA no permite pedir un TA nuevo mientras hay uno vigente). Un TA que vence en menos de 10 minutos se considera vencido. Los seis campos se ponen en null al reemplazar el certificado.
- **`afip.ts` está fijado en 3.2.2** (sin `^`). `patches/afip.ts+3.2.2.patch` (aplicado por `patch-package` en `postinstall`) agrega `CondicionIVAReceptorId` (RG 5616) a los WSDL incluidos, en el orden de la secuencia, porque node-soap serializa según el WSDL y ARCA exige ese orden. El `Dockerfile` copia `patches/` **antes** de `npm ci`. Al actualizar `afip.ts` hay que regenerar el patch (`npx patch-package afip.ts`).
- **`afip.ts` y `soap` van en `serverExternalPackages`** (`next.config.ts`): `afip.ts` arma la ruta de sus WSDL con `path.resolve(__dirname, "wsdl/")`; si Turbopack lo empaqueta, `__dirname` queda como `/ROOT/node_modules/afip.ts/...` y toda llamada a ARCA falla con `ENOENT`. Externos, se cargan desde `node_modules` y el output standalone copia la carpeta `wsdl/` (con el patch).
- **Fechas fiscales con offset fijo de Argentina** (`shared/utils/fiscal-date.ts`): no dependen de la zona horaria del servidor, que corre en UTC (**no definir `TZ`**: un `TZ` global desplaza los límites de día de los reportes contables). Se usa `-03:00` fijo (Argentina no tiene horario de verano), como `import-dates.ts`:
  - `toFiscalDate(date)`: mediodía argentino (15:00 UTC) del día argentino de la fecha; sin argumento, el día argentino de hoy. La fecha de emisión se guarda siempre así: `createInvoiceSchema` (crear/editar factura y "ya emitida"), facturar remitos, ND/NC por diferencia de cambio y el valor por defecto del formulario.
  - `formatFiscalDate(date, format)`: `CbteFch`, `FchServDesde/Hasta`, `FchVtoPago` y la ventana de fechas (`voucher-mapping.ts`, "hoy" = día argentino), la `fecha` del QR y las fechas del PDF (emisión, vencimiento, vencimiento del CAE).
  - `parseFiscalDate('YYYYMMDD')`: el vencimiento del CAE que informa ARCA (`service.server.ts`) se guarda al mediodía argentino de ese día.
- `client.server.ts` agrega `:!DHE` a `tls.DEFAULT_CIPHERS`: el WSFE de producción negocia DHE con claves de 1024 bits y OpenSSL 3 las rechaza (`dh key too small`) en entornos con nivel de seguridad 2 (Debian/Ubuntu); `afip.ts` no permite pasar opciones TLS, así que se excluye DHE para todo el proceso y ARCA cae a ECDHE.

#### Pantalla `/dashboard/commercial/arca` (permiso `commercial.arca`)

Generar clave privada + CSR (alias ≥ 3 caracteres, por ambiente), subir el `.crt` (se valida contra la clave y se lee el vencimiento; **un certificado vencido se rechaza**), importar un par certificado/clave existente (mismo control), **Activar** (una activa por empresa), **Probar conexión** (FEDummy + puntos de venta habilitados para web service) y registro de los últimos pedidos (`arca_requests`). Ambientes: `HOMOLOGACION` y `PRODUCCION`. La tarjeta de cada ambiente muestra el vencimiento del certificado y avisa cuando faltan menos de 30 días (`EXPIRY_WARNING_DAYS` en `_ArcaCredentialCard.tsx`). Su botón dice **Cargar certificado** mientras la credencial espera el `.crt` y **Reemplazar certificado** cuando ya tiene uno. El paso 3 del asistente (cargar el certificado) solo aparece con permiso `update`.

**CUIT de la empresa:** generar o importar un certificado exige un CUIT válido en `Company.taxId` (11 dígitos con dígito verificador, `normalizeCuit` de `shared/utils/cuit.ts`). Con uno faltante o inválido, la pantalla muestra `_ArcaCompanyCuitNotice` con el enlace a editar la empresa y deshabilita **Generar solicitud** e **Importar**; el servidor igual lo rechaza con `ARCA_INVALID_CUIT_MESSAGE`. El formulario de empresa valida el CUIT al crear y al editar (`normalizeCompanyTaxId` en `companies/shared/tax-id.ts`: obligatorio el formato válido solo si el país es Argentina —o "AR"— o está vacío; se guarda como `XX-XXXXXXXX-X`, y vaciar el campo al editar lo borra).

**Errores:** `generateArcaCsr`, `uploadArcaCertificate`, `importArcaKeyPair`, `activateArcaCredential` y `deleteArcaCredential` devuelven `ActionResult` (`toActionResult`) en lugar de tirar, porque en producción Next.js oculta el mensaje de los errores de las server actions. Los errores de negocio (`UserFacingError`, también los de `shared/lib/arca/certificates.ts`) llegan tal cual; los inesperados se registran con `logger` y se muestran con un mensaje genérico. Los componentes los leen con `unwrapActionResult` dentro del `mutationFn`.

- Los PEM (certificado y clave) tienen un tope de **20.000 caracteres** (`ARCA_PEM_MAX_CHARS`): lo valida el schema en el servidor y el formulario antes de leer el archivo.
- Los errores de validación de las acciones (`parseInput`) muestran el primer mensaje de Zod, no el JSON de todos los errores.
- Los últimos 50 pedidos se muestran en una tabla simple (sin paginación ni orden: vienen todos del servidor).

#### Numeración

- En un punto de venta electrónico (`afipEnabled`) el borrador se crea con `number = null` y `fullNumber = 'NNNN-BORRADOR'` (`resolveDraftNumbering`). Los puntos de venta manuales no cambian (último + 1). `SalesInvoice.number` es nullable por esto.
- `afipEnabled` solo se puede activar con una credencial activa y con certificado, y **no se puede cambiar mientras el punto de venta tenga borradores sin CAE** (cambiaría la numeración): "Confirmá o anulá los borradores de este punto de venta…" (los borradores de venta se anulan, no se eliminan).
- Al editar un punto de venta que ya tiene comprobantes numerados (`countNumberedVouchers`), activar la facturación electrónica muestra un aviso: los números los asigna ARCA y, si su secuencia para ese punto de venta no coincide con la local, la confirmación falla (`ArcaNumberConflictError`). Conviene un punto de venta dado de alta solo para factura electrónica.

#### Confirmar = autorizar

`confirmInvoice` (`invoices/list/actions.server.ts`) en un PV electrónico, para facturas sin CAE:

1. Valida la fecha de emisión contra la ventana de ARCA (`ARCA_DATE_WINDOW_DAYS`: 5 días con productos, 10 con servicios o ambos). La excepción es un intento anterior recuperable (ver más abajo).
2. Dentro de la transacción, `reserveArcaNumber` toma un **advisory lock** por empresa + punto de venta + tipo de comprobante (serializa confirmaciones), consulta el último autorizado y reserva **último + 1**; guarda el `fullNumber`.
3. El **CAE se pide como último paso de la transacción** (después del stock y el asiento contable): si ARCA rechaza, todo se revierte y la factura queda en `DRAFT`.
4. El `number` se escribe **junto con el CAE** (`authorizeReservedInvoice`), después de registrar el pedido. Motivo: modificar una columna de un índice único toma un lock `FOR UPDATE` sobre la fila de la factura, y el insert en `arca_requests` (otra conexión, con FK a la factura) quedaría bloqueado esperándolo.
5. Cada `FECAESolicitar` se registra en `arca_requests` con el cliente Prisma global (**fuera de la transacción**, sobrevive al rollback). Si no hubo respuesta de ARCA, el registro lleva `response.noResponse = true`. Cuando un reintento comprueba que ese intento no se autorizó, agrega una fila de resolución (`response.resolved = 'not-authorized'`, ver abajo).
6. Un rechazo devuelve `{ success: false, error, arca: { observations, errors } }` (no tira). También devuelven `success: false` los errores de validación, de credencial, de número ya tomado y de comunicación (`arcaFailure`). Si la transacción vence esperando a ARCA se informa `ArcaTransactionTimeoutError` ("Volvé a confirmar sin modificar los datos: si ARCA llegó a autorizar el comprobante, se recupera su CAE…"), que vale para facturas y para las ND/NC por diferencia de cambio.
7. Con el CAE se guarda **`arcaEnvironment`** (`HOMOLOGACION` | `PRODUCCION`, el ambiente de la credencial con la que se autorizó), también al recuperar y en las notas automáticas. Las facturas "ya emitidas" lo dejan en null. El request guardado en `arca_requests` lleva además `_emisor: { cuit, environment }`.

**Recuperación** (reintento tras un corte): se busca el último `FECAESolicitar` de la factura. Si fue aprobado, o quedó sin respuesta, se consulta en ARCA **el número que esa factura efectivamente envió** (`CbteDesde`), no el último: otra factura pudo autorizarse después. Aprobado → coincide por CAE; sin respuesta → coincide por tipo, receptor, total y fecha. Si coincide y ningún comprobante local tiene ese número, se guarda el CAE recuperado sin pedir otro. Un rechazo no se recupera.

Antes de aceptar la recuperación se compara el pedido que se armaría hoy (`buildWsfeVoucher` con el número enviado, sin la ventana de fechas) con el enviado: **punto de venta, tipo, documento del receptor, total y fecha**. Si difieren, error explícito ("El comprobante cambió después de enviarlo a ARCA (…) y ARCA ya autorizó el número N con los datos anteriores…"): ni se recupera en silencio ni se pide otro número (sería un duplicado fiscal).

Un borrador con un intento recuperable (aprobado o sin respuesta) **no se puede editar ni anular** (`updateInvoice` / `cancelInvoice`: "Este borrador tiene una autorización pendiente en ARCA: confirmalo para recuperarla").

**Resolución de un intento sin respuesta**: si al reintentar ARCA no tiene el número enviado, o lo tiene con otros datos, se sabe que no se autorizó. `reserveArcaNumber` registra entonces (prisma global, sobrevive al rollback) una fila `FECAESolicitar` con `response: { resolved: 'not-authorized', number }` (mismo `invoiceId`, o `_context` en las notas). Desde ahí el intento deja de ser recuperable: aunque la confirmación falle después (por ejemplo, por la ventana de fechas), el borrador ya se puede editar o anular.

**Borradores "ya emitidos"** (cargados con CAE a mano o desde archivo) se confirman **sin ARCA**.

#### Reglas del comprobante

- Un comprobante con CAE **no se anula** (`canCancelInvoice`): se corrige con una nota de crédito.
- Notas de crédito/débito: el comprobante asociado es la factura original, que debe estar numerada y, si es electrónica, tener CAE. Si ARCA asigna un número que ya existe localmente, se rechaza con `ArcaNumberConflictError` (usar un PV solo para factura electrónica).
- **Diferencia de cambio**: la ND/NC se valida completa antes de autorizar (`validateArcaInvoice`) y se autoriza **al final** de `confirmReceipt`; los errores de ARCA se devuelven como `{ success: false, ... }`.
  - Solo se autoriza en ARCA si la factura es de un PV electrónico **y la empresa tiene credencial activa**. Sin credencial, la nota se genera como antes de la integración: numeración local, sin CAE (y el recibo muestra "La factura todavía no tiene CAE: la nota por diferencia de cambio también se generará sin CAE.").
  - **Recuperación**: el log de la nota no se vincula a la factura (se crea en la misma transacción); lleva en el request `_context: { receiptId, originalInvoiceId, voucherType }`. Si la nota 1 se autoriza y la 2 falla, el recibo se revierte; al reintentarlo (mismo recibo), `reserveArcaNumber` busca el último intento por esa clave y recupera el CAE de la nota 1 sin volver a pedirlo.
  - **Reintento otro día**: si el último intento de la nota fue aprobado, `createExchangeDifferenceDocument` la recrea con la fecha enviada (`approvedAttemptIssueDate`: mediodía argentino del `CbteFch`) y `validateArcaInvoice` no le aplica la ventana de fechas (como `confirmInvoice` con un intento recuperable). Así la recuperación coincide con lo autorizado. Con un intento sin respuesta se usa la fecha de hoy (si no estaba autorizado, queda resuelto y se pide un número nuevo).
  - Timeout de la transacción del recibo: 60 s + 30 s por nota electrónica, con tope de 5 minutos (`receiptTransactionTimeout`).
- Siempre se informa `MonId = 'PES'` y `MonCotiz = 1` (las facturas en dólares se emiten en pesos; ver "Facturación en Dólares").
- Concepto (productos / servicios / ambos) según el tipo de los productos de las líneas.
- Los **importes del encabezado** son la fuente de verdad (neto gravado, no gravado, exento, IVA, total); las líneas solo reparten por alícuota y el IVA nunca se asigna al grupo de alícuota 0%.
- **QR (RG 4892)** en el PDF cuando la factura tiene CAE y número (`shared/lib/arca/qr.ts`, `InvoiceTemplate.tsx`). El CUIT emisor sale de la credencial del ambiente que dio el CAE o, si no hay, del `_emisor` del pedido aprobado; el receptor, del `DocTipo`/`DocNro` del pedido aprobado (buscado por CAE, `pdf/qr-source.server.ts`). Sin esos datos (factura "ya emitida") se usan el CUIT de la empresa (11 dígitos) y el documento del cliente (99/0 si no es válido). Así el QR no cambia si después se edita el cliente o la empresa.
- **CAE de homologación** (`arcaEnvironment = 'HOMOLOGACION'`): el PDF no lleva QR y en lugar de "Comprobante autorizado por ARCA" dice **"HOMOLOGACIÓN — sin validez fiscal"**.
- Estado ARCA en la lista (columna "ARCA"): `Autorizada` (con CAE), `Homologación` (CAE de homologación), `Borrador` (PV electrónico sin confirmar) o `—` (`getArcaStatus`). El detalle muestra el mismo distintivo junto al CAE.

#### Consulta de padrón

En el alta de clientes, el botón **Consultar en ARCA** completa razón social, condición de IVA y domicilio desde `ws_sr_constancia_inscripcion` (`lookupClientCuit`). Exige permiso `commercial.clients` → `create` y se oculta si la empresa no tiene credencial activa con certificado (`canLookupClientCuit`). Nunca tira: devuelve `errorMessage`.

El alta de leads tiene el mismo botón (`lookupLeadCuit` / `canLookupLeadCuit`, permiso `commercial.leads` → `create`): completa solo razón social y domicilio, y solo si están vacíos. Ambas acciones chequean su permiso y delegan en `shared/padron/lookup.server.ts` (`lookupPadronByCuit(companyId, cuit)`, `server-only`, sin permisos). El botón (`shared/padron/_CuitPadronLookup`) recibe por props las funciones de consulta, y `buildPadronPatch` vive en `shared/padron/padron-fill.ts`.

#### Migraciones

`20260625150000_arca_integration` (tablas), `20261222104800_arca_credentials_v2` (`is_active`, `alias`, vencimiento, `certificate` nullable, `sales_invoices.number` nullable, índice único parcial, CUIT solo dígitos), `20261222111001_arca_padron_ticket` (TA del padrón), `20261222120000_arca_permissions` (copia `commercial.points-of-sale` → `commercial.arca` en roles y overrides) y `20261222200058_sales_invoice_arca_environment` (`sales_invoices.arca_environment`, nullable).

#### Prueba en homologación (checklist)

Pendiente de hacer con el certificado de la empresa.

**Hacerla en una base local o de prueba, nunca sobre los datos reales de producción.** Los números que asigna homologación son una secuencia aparte: en la base real quedarían facturas numeradas que después chocan con la secuencia de producción del mismo punto de venta (`ArcaNumberConflictError`), y comprobantes con CAE sin validez fiscal mezclados con los reales (aunque quedan marcados como "Homologación").

1. Con `ARCA_ENCRYPTION_KEY` cargada, en **Comercial → ARCA** elegir *Homologación*, generar la solicitud (.csr) y subirla en el sitio de WSASS de ARCA con el CUIT de la empresa; asociar el certificado al servicio `wsfe`.
2. Descargar el .crt, cargarlo en la tarjeta de Homologación, **Activar** y **Probar conexión**: tiene que dar "Conexión correcta".
3. Habilitar un punto de venta electrónico (uno dado de alta en ARCA para web services) y confirmar:
   - Factura A a un responsable inscripto.
   - Factura B a un consumidor final sin documento.
   - Nota de crédito A asociada a la primera.
   - Factura C, si la empresa es monotributista.
4. Verificar que todos queden con CAE, con números correlativos, y que el QR del PDF abra en ARCA.
5. Forzar un rechazo (por ejemplo, editar en la base la fecha de emisión de un borrador a hace 8 días): el borrador tiene que seguir en borrador y mostrar el motivo.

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
| Asiento Contable | Siempre | Dr: Caja/Banco + Ret. Sufridas → Cr: Ctas por Cobrar. Con ajuste por redondeo: ajuste < 0 → Cr Diferencias por redondeo; ajuste > 0 → Dr Diferencias por redondeo |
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
| Asiento Contable | Siempre | Dr: Ctas por Pagar → Cr: Caja/Banco + Ret. Emitidas. Con ajuste por redondeo: ajuste < 0 → Dr Diferencias por redondeo; ajuste > 0 → Haber |

### Ajuste por Redondeo en OP y Recibos

Spec: `docs/superpowers/specs/2026-12-23-ajuste-por-redondeo-op-recibos-design.md`.

- `roundingAdjustment` (Decimal(15,2), default 0) en `PaymentOrder` y `Receipt` = imputado − (pagos + retenciones). Negativo = se pagó/cobró de más. Se admite hasta **$1 inclusive** en ambos sentidos; más se rechaza: "La diferencia entre facturas y pagos + retenciones supera $1 de redondeo". Las OP de devolución a socios quedan fuera (siempre 0).
- La factura/gasto se cancela completa (el ítem imputa todo el pendiente). Ejemplo: factura con 86.024,92 pendientes pagada con transferencia de 86.025 → ajuste −0,08 → Dr Proveedores 86.024,92 + Dr Diferencias por redondeo 0,08 = Cr Banco 86.025.
- Asiento contra `AccountingSettings.roundingDifferencesAccountId` ("Cuenta de Diferencias por Redondeo"). OP: ajuste negativo → Debe, positivo → Haber. Recibo: negativo → Haber, positivo → Debe.
- Confirmar con ajuste ≠ 0 y sin esa cuenta se bloquea ("Configurá la cuenta de Diferencias por redondeo en Contabilidad → Configuración para confirmar documentos con ajuste por redondeo") **solo si la empresa lleva libros en la app** (hay `AccountingSettings` y la cuenta de Proveedores (OP) / Clientes (recibo) configurada; no depende de que el módulo Contabilidad esté activo, igual que el armado del asiento); si no, confirma sin asiento, como antes.
- UI: los formularios muestran "Ajuste por redondeo" en ámbar cuando 0 < |diferencia| ≤ $1 y permiten guardar; el detalle y el PDF lo muestran si es ≠ 0. Los recibos no se editan.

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

## CRM / Seguimiento

Seguimiento comercial de leads y clientes: historial, compromisos, correos redactados y pantalla de pendientes.

### Modelos (Prisma)

| Modelo | Uso |
|--------|-----|
| `CrmActivity` | Historial. `type` (llamada, reunión, … o `SYSTEM`); los `SYSTEM` llevan `systemEvent` (`CrmSystemEvent`: cambio de estado, conversión, presupuesto enviado/aceptado/rechazado/vencido, correo enviado/respondido, compromiso cumplido) |
| `CrmCommitment` | Compromiso con `party` (`US` nosotros / `THEM` ellos), `dueDate` (`@db.Date`) y `status` PENDING/DONE/CANCELLED. Puede colgar de una actividad (`activityId`) o de un correo (`emailId`, el seguimiento sugerido) |
| `CrmEmail` | Correo redactado para copiar y pegar: PENDING → SENT → REPLIED, o DISCARDED. `sendOn` (@db.Date), `sentAt`, `repliedAt`. **El sistema no envía correos** |
| `Contact` | `isPrimary`: un lead o cliente tiene varios contactos y uno principal |

Cada `Crm*` pertenece a un `leadId` **o** a un `contractorId` (cliente) y a una `companyId`. Las inversas en `Lead`/`Contractor` son `crmActivities`, `crmCommitments`, `crmEmails`. Detalle en `docs/architecture/data-model.md`.

### Dónde está el código

| Qué | Path |
|-----|------|
| Constantes y fechas (`FOLLOWUP_SUGGESTED_DAYS=5`, `NO_REPLY_AFTER_DAYS=7`, `UPCOMING_DAYS=7`, `todayKey`, `classifyDue`) | `src/shared/lib/followup/` |
| Próximo paso (`pickNextStep`, `needsNextStep`) | `src/shared/lib/followup/next-step.ts` |
| Visibilidad (`visibleFollowupWhere`) y consulta de la pantalla (`getFollowupOverview`) | `src/shared/lib/followup/visibility.ts`, `queries.server.ts` (con `server-only`; **no** se re-exporta desde el índice, se importa por su path) |
| Server actions de actividades, compromisos y correos | `modules/commercial/features/followup/*-actions.server.ts` |
| Componentes compartidos (historial, compromisos, correos, contactos) | `modules/commercial/features/followup/components/` (los usan la ficha del lead y la pestaña del cliente) |
| Pantalla Seguimiento | `modules/commercial/features/followup/page/` → ruta `/dashboard/company/commercial/followup` |
| Ficha del lead | `modules/commercial/features/leads/detail/` → `/dashboard/company/commercial/leads/[id]` |
| Pestaña del cliente | `clients/[id]?tab=followup` |
| Eventos automáticos, destino y traspaso | `modules/commercial/shared/followup/` (`events.server.ts`, `target.server.ts`, `transfer.server.ts`) |

### Pantalla Seguimiento

`getFollowupOverview(companyId, today)` hace **una consulta por sección** (compromisos pendientes, correos PENDING/SENT, leads sin próximo paso) y reparte los compromisos en JS con `classifyDue`: `overdue`, `today`, `upcoming` (solo `US`) y `waitingOnThem` (`THEM`). Correos sin respuesta: SENT con `sentAt` anterior a hoy − 7 días. "Hoy" es el día de Argentina (`todayKey()`); las fechas sin hora se comparan como claves `'YYYY-MM-DD'`.

**Leads fuera de juego:** `visibleFollowupWhere()` deja solo los pendientes con `contractorId` (clientes, incluidos los leads ya convertidos) o de leads `isActive` con estado NEW/CONTACTED (desde la Fase 2, `NEGOTIATING` ya no existe: el avance del negocio vive en la oportunidad; ver `lead_status_without_negotiating`). Los de leads REJECTED, INACTIVE o eliminados se ocultan sin modificarse y reaparecen si el lead vuelve. Se aplica en la pantalla y en el widget del dashboard.

**Secciones de la Fase 2.** `getFollowupOverview` suma tres listas:
- `stalledOpportunities`: las oportunidades abiertas con `stalled != null` del `getOpportunityBoard` (mismas reglas y mismo orden que el tablero; no hay una segunda implementación). Cada fila muestra el motivo y enlaza a `/dashboard/company/commercial/opportunities?open=<id>`.
- `quotesNoReply`: presupuestos `SENT` cuya fecha de envío es anterior a hoy − `QUOTE_NO_REPLY_DAYS` (7; "hace 8 días" entra, "hace 7" no), ordenados por fecha de envío ascendente. Fecha de envío = `occurredAt` del evento `SYSTEM` `QUOTE_SENT` más reciente del presupuesto (como día argentino) y, si no hay (enviados antes de la Fase 1), `issueDate`.
- `quotesExpiring`: presupuestos `SENT` con `expirationDate` entre hoy y hoy + `QUOTE_EXPIRING_DAYS` (7) inclusive, ordenados por vencimiento.

Las dos listas de presupuestos salen de **una sola consulta** (`quote.findMany` con el evento más reciente en un select anidado, sin N+1) que aplica `visibleFollowupWhere()` como a los compromisos. `QuoteRow = { id, number, status, total, currency, sentOn, expirationDate, target }` (total en `Number`). La pantalla (`FollowupPage`) muestra la sección de oportunidades solo con `commercial.opportunities` view y las de presupuestos solo con `commercial.quotes` view (sin redirigir); `getFollowupPageData` además vacía esas listas si falta el permiso. Las filas de presupuesto enlazan a `/dashboard/company/commercial/quotes/<id>`.

### Eventos automáticos

`recordCrmEvent` crea actividades `SYSTEM` desde: cambio de estado del lead, conversión, cambios de estado de presupuestos, correo enviado/respondido y compromiso cumplido. "Marcar como enviado" puede crear un compromiso `US` "Seguimiento: <asunto>" (sugerido a 5 días) vinculado al correo; "Registrar respuesta" lo completa si sigue pendiente.

### Descartar y recuperar un lead

`leads/shared/discard-actions.server.ts` (permiso `commercial.leads` → update, devuelven `ActionResult`). El estado `REJECTED` se muestra como «Descartado».

- `discardLead(id, { reason, note })`: motivo obligatorio (`CrmLossReason`, el mismo de las oportunidades perdidas; `OTHER` exige nota). Guarda `discardReason`, `discardNote`, `discardedAt` y `discardedFrom`, registra el evento con el motivo y detiene las secuencias. No aplica a leads CONVERTED.
- `recoverLead(id)`: vuelve a NEW si estaba así al descartarlo; si no, a CONTACTED. Limpia los campos de descarte; el motivo queda en el historial.
- `updateLead` y `updateLeadStatus` rechazan pasar desde o hacia `REJECTED`, para que no se pueda descartar sin motivo. Los leads rechazados antes de este cambio no tienen motivo («sin registrar»).

### Conversión lead → cliente

Ambos caminos de conversión llaman a `transfer.server.ts`, que mueve al cliente todo el seguimiento (actividades, compromisos, correos), los contactos y **todos** los presupuestos del lead. Un lead CONVERTED redirige a la ficha del cliente, así nada nuevo se crea con `leadId` después de convertir.

### Sitio web de leads y clientes

`Lead.website` y `Contractor.website` (opcionales, migración `20261225130000_lead_client_website`). El formulario valida con `websiteSchema` y las acciones guardan con `websiteForSave` (`commercial/shared/website-field.ts`), que completa `https://` y solo admite http/https. Ambos caminos de conversión copian `lead.website` al cliente.

### Permisos

Módulo `commercial.followup` (view/create/update/delete): `update` cubre completar, posponer, marcar enviado y registrar respuesta. Contactos múltiples usan `commercial.contacts`. La ficha del lead exige además `commercial.leads`:view; la pestaña del cliente, `commercial.clients`:view. Mapeado al módulo activable `commercial`. Se aplica con `checkPermission` en actions, `PermissionGuard` en páginas y `usePermissions` en componentes cliente.

### Convención ActionResult

Las mutaciones devuelven `ActionResult<T>` (`src/shared/utils/action-result.ts`) en vez de lanzar, porque en producción Next.js oculta el mensaje de los errores de server actions. Los `UserFacingError` conservan su mensaje; el resto se loguea y se reemplaza por un texto genérico (`followupResult` en `helpers.server.ts`). En el cliente se usa el hook `useFollowupAction`, que muestra el toast y refresca la pantalla.

---

### Sidebar del espacio Gestión (Fase 3)

Datos del menú en `src/shared/components/layout/nav-config.ts` (`navMain`, `getNavConfig`, `navSecondary`, `collectNavHrefs`; sin JSX, con test que compara el conjunto de `href`). `_AppSidebar.tsx` solo renderiza y filtra (RBAC → industria → módulos activos → espacio). Orden:

| Grupo | Ítems |
|---|---|
| Dashboard | — |
| Ventas | Clientes · Remitos de Entrega · Facturas de Venta |
| Compras | Proveedores · Órdenes de Compra · Facturas de Compra · Remitos de Recepción · Gastos |
| Tesorería | Flujo de Caja · Cajas · Cuentas · Cheques · Recibos de Cobro · Órdenes de Pago · Socios · Tarjetas · Cuotas de Tarjeta · Retenciones · Proyecciones · Saldos Pendientes |
| Comercial | Leads · Seguimiento · Contactos · Cotizaciones · Oportunidades |
| Almacenes | Almacenes · Productos · Listas de Precios · Inventario · Movimientos · Equivalencias |
| Empleados · Equipos · Documentos · Contabilidad | sin cambios |
| **Configuración** (antes «Empresa») | subgrupos Administración, General, RRHH, Equipos, Almacenes, Comercial (incluye Puntos de Venta, ARCA y «Secuencias de seguimiento»), Contabilidad |
| **Reportes** (debajo de Configuración) | Reportes de Ventas · Informes Impositivos · Reportes de Compras · Reportes Comerciales |

Se eliminó el ítem deshabilitado «Sistema → Configuración». No se cambió ningún `module` ni `href` existente: todos los grupos movidos usan módulos `commercial*` o `null`, así que siguen en el espacio Gestión.

### Oportunidades (Fase 2): acciones

`modules/commercial/features/opportunities/actions.server.ts` (permiso `commercial.opportunities`: create → `createOpportunity`; update → `updateOpportunity`, `changeOpportunityStage`, `linkQuoteToOpportunity`, `unlinkQuoteFromOpportunity`; delete → `deleteOpportunity`). `changeOpportunityStage` usa un `updateMany` condicionado a `fromStage` (si cambió: "La oportunidad cambió de etapa; actualizá la página"), exige motivo al perder (y nota si es "Otro"), limpia `closedAt`/`lossReason`/`lossNote` al reabrir y devuelve `offerConversion` cuando se gana una oportunidad de un lead sin convertir. Los helpers compartidos `assertOpportunityOwner` y `advanceOnQuoteSent` (Contacto → Presupuesto enviado, nunca retrocede) están en `modules/commercial/shared/followup/opportunity-link.server.ts` y reciben el db/tx como primer argumento.

### Secuencias (Fase 3): disparadores y detenciones

El motor vive en `src/shared/lib/followup/sequences.server.ts`; cada llamada corre dentro de la `prisma.$transaction` del hecho que la dispara (el arranque y el avance toman un lock advisory).

| Acción | Efecto en las secuencias |
|---|---|
| `updateQuoteStatus` → SENT | `autoStartSequence('QUOTE_SENT', { quoteId, leadId, contractorId, opportunityId })` |
| `updateQuoteStatus` → ACCEPTED / REJECTED, presupuesto vencido (`checkExpiredQuotes`) | `stopSequenceRuns({ quoteId }, 'QUOTE_CLOSED')` |
| `changeOpportunityStage` → WON / LOST | `stopSequenceRuns({ opportunityId }, 'OPPORTUNITY_CLOSED')` |
| `deleteOpportunity` | `stopSequenceRuns({ opportunityId }, 'OPPORTUNITY_CLOSED')` en la misma transacción; falla si es la renovación de un abono («Es la renovación de un abono: marcala como perdida o da de baja el abono») |
| `linkQuoteToOpportunity` | el run ACTIVE del presupuesto y sus compromisos PENDING pasan a la oportunidad (`opportunityId`), así los detienen sus WON/LOST y se ven en el panel |
| `deleteLead` (baja lógica) | `stopSequenceRuns({ leadId }, 'LEAD_REJECTED')` en la misma transacción |
| `cancelSubscription` | detiene las secuencias del abono y cierra su renovación abierta como LOST (motivo `OTHER`, evento `OPPORTUNITY_LOST`) |
| `reactivateSubscription` | si queda una renovación abierta, `autoStartSequence('RENEWAL', …)` para el nuevo vencimiento; si no, `ensureRenewalOpportunities` crea una con su arranque |
| `createLead` | `autoStartSequence('LEAD_CREATED', { leadId })` |
| `discardLead` (→ REJECTED) | `stopSequenceRuns({ leadId }, 'LEAD_REJECTED')`; `recoverLead` no las reanuda |
| `transferLeadFollowupToClient` | detiene los runs `LEAD_CREATED` (`LEAD_CONVERTED`) y pasa el resto de los runs ACTIVE al cliente |
| `completeCommitment` | avanza el run; devuelve `{ nextStep: { dueDate, action } \| null }` y la UI muestra «Compromiso cumplido · próximo paso: <acción> el <fecha>» |
| `cancelCommitment` del paso actual de un run ACTIVE | `stopSequenceRuns({ runId }, 'MANUAL')` |

### Secuencias (Fase 3): pantallas

Código en `modules/commercial/features/sequences/` (`validators.ts`, `actions.server.ts`, `queries.server.ts`, `query-keys.ts`, `config/`, `runs/`).

- **Configuración**: `/dashboard/company/crm-sequences` (Configuración → Comercial → "Secuencias de seguimiento", módulo `commercial.followup`; la página exige `update` con redirect). `getSequences` crea las secuencias de entrada si la empresa no tiene ninguna (`ensureDefaultSequences` dentro de una transacción). Tabla con nombre, disparador, automática, activa (interruptor), editar y eliminar (AlertDialog que avisa cuántas están en curso). El formulario usa `useFieldArray` para los pasos (1 a 10, subir/bajar); en RENEWAL los días son "antes del vencimiento".
- **Regla de diseño**: a lo sumo **una secuencia activa con arranque automático por disparador** (el disparador MANUAL nunca es automático). `createSequence`/`updateSequence` lo verifican con un lock advisory por empresa y disparador y fallan con «Ya hay una secuencia automática para ese disparador». `updateSequence` reemplaza los pasos; los runs en curso siguen por `order` y, si ya no existe su paso, se completan al cumplir el compromiso actual.
- **Acciones** (`ActionResult`): `createSequence`, `updateSequence`, `deleteSequence` (baja lógica: detiene los runs con `SEQUENCE_DELETED` y marca `deletedAt` + `isActive=false`; el historial de runs se conserva; ninguna lectura —lista, `getStartableSequences`, arranque automático, validación de automática única— ve las eliminadas, y `ensureDefaultSequences` solo siembra si la empresa no tiene ninguna fila, eliminadas incluidas) con `commercial.followup` update; `startSequence` (create) solo para disparadores MANUAL y LEAD_CREATED («Esta secuencia arranca sola» para el resto; «Esta secuencia ya está en curso» si el motor detecta un duplicado) y `stopSequence` (update, motivo MANUAL).
- **Fichas**: `_StartSequenceButton` ("Iniciar secuencia") y `_ActiveRunsBanner` («Secuencia <nombre> · paso <n> de <total>» + Detener) aparecen en `_FollowupWorkspace` (lead/cliente) y en `_OpportunityFollowup` (con `opportunityId`, y el aviso muestra solo las de esa oportunidad). Leen `getStartableSequences` / `getActiveRuns` con React Query (prefijo `SEQUENCES_QUERY_KEY`, invalidado por `useFollowupAction`).
- **Etiqueta**: `CommitmentRow.sequenceTag`, `CommitmentItem.sequenceTag` y `OpportunityCard.nextStepTag` salen de `commitmentSequenceTag` (`shared/lib/followup/sequence-tag.ts`): «<secuencia> <n>/<total>». Se muestra en Seguimiento, fichas, panel y tarjeta del tablero.

### Oportunidades (Fase 2): tablero

Ruta `/dashboard/company/commercial/opportunities` (ítem "Oportunidades" bajo "Seguimiento"; permiso `commercial.opportunities` view con redirect). Código en `modules/commercial/features/opportunities/board/`:

- `OpportunitiesBoard.tsx` (Server Component) trae `getBoard()` y se lo pasa a `_Board`, que lo mantiene con `useQuery` (clave `OPPORTUNITY_BOARD_QUERY_KEY`, `initialData` del servidor). Toda mutación del tablero invalida esa clave.
- Columnas abiertas Contacto / Presupuesto enviado / Negociación y Ganado / Perdido (últimos 30 días) angostas y expandibles. Tarjeta: empresa con marca Lead/Cliente, nombre, próximo paso con Hoy/Vencido, motivo de trabada, aviso de presupuesto aceptado (con "Marcar ganada"), monto y fecha de cierre en chico. Sin totales de plata.
- Filtros "Todas" / "Para hoy" / "Trabadas" y búsqueda por empresa u oportunidad (`board-filters.ts`, estado local; los filtros solo dejan pasar oportunidades abiertas).
- Escritorio: arrastrar con `@dnd-kit`. Mobile (< md): pestañas por etapa y selector de etapa en la tarjeta; ambos van por el mismo flujo (`useStageChange`).
- `stage-change-reducer.ts` (puro, con tests) concentra el estado optimista: mover aplica el cambio al instante (`applyOverrides`); error del servidor restaura la tarjeta y muestra el mensaje; soltar en Perdido no llama al servidor hasta confirmar el motivo (`_LossReasonDialog`; cancelar deja todo igual); soltar en la misma columna no hace nada; `offerConversion` abre `_WonConversionDialog`, que reutiliza `_ConvertLeadModal` de leads (solo si el usuario puede ver y aprobar leads).
- Arrastrar y cambiar de etapa requieren `commercial.opportunities` update; "Nueva oportunidad" (`_OpportunityFormDialog` + `_OwnerPicker`, que usa `getOpportunityOwnerOptions`) requiere create. El diálogo también sirve para editar y para una empresa ya elegida (`target`).

**Panel lateral de la oportunidad** (`modules/commercial/features/opportunities/panel/`): `OpportunitiesBoard` renderiza `_BoardWithPanel`, que envuelve a `_Board` y abre `_OpportunitySheet` (shadcn `Sheet`, ancho completo en mobile) al tocar una tarjeta o al entrar con `?open=<id>` (la URL se reescribe con `history.replaceState`, sin recargar el servidor; cerrar quita el parámetro). El panel lee `getOpportunityDetail` con React Query (clave `opportunityDetailQueryKey(id)`, prefijo `OPPORTUNITY_DETAIL_QUERY_KEY`); toda mutación (cambio de etapa, editar, eliminar, vincular presupuestos y las acciones de seguimiento vía `useFollowupAction`) invalida también `OPPORTUNITY_BOARD_QUERY_KEY`.
- `_OpportunityHeader`: empresa con enlace a su ficha (lead `/leads/<id>`, cliente `/clients/<id>?tab=followup`; sin enlace si la oportunidad quedó sin lead ni cliente), selector de etapa (mismo `useStageChange` del tablero, con motivo de pérdida y oferta de conversión), monto, fecha de cierre, Editar (`_OpportunityFormDialog`) y Eliminar (AlertDialog). Editar/mover/vincular requieren `commercial.opportunities` update; eliminar, delete.
- `_AcceptedQuoteBanner`: «Presupuesto <número> aceptado — ¿marcar como ganada?» con un botón que pasa a Ganado por `useStageChange`.
- `_OpportunityFollowup` (solo con `commercial.followup` view; los botones Actividad / Compromiso / Correo, con create) reutiliza `_CommitmentsPanel` (Completar / Posponer) y `_Timeline` de la Fase 1 con el historial filtrado por la oportunidad.
- `_OpportunityQuotes` (solo con `commercial.quotes` view) lista los presupuestos vinculados y permite "Vincular presupuesto" (`_LinkQuoteDialog`, presupuestos de la empresa sin oportunidad) o desvincular.
- Los diálogos de Actividad, Compromiso y Correo de la Fase 1 aceptan `opportunities: { id, name }[]` y `defaultOpportunityId` y muestran el campo opcional "Oportunidad" (`_OpportunitySelect`) solo si hay opciones. La preselección es `pickDefaultOpportunity` (`modules/commercial/shared/followup/default-opportunity.ts`): la indicada; si no, la única opción; si no, vacío. Al editar un registro se conserva su oportunidad actual.

### Oportunidades (Fase 2): fichas y presupuesto

- **Ficha del lead y del cliente.** `FollowupSection` trae `getEntityOpportunities(target)` solo con `commercial.opportunities` view (sin permiso la sección no aparece) y se lo pasa a `_FollowupWorkspace`, que muestra el panel "Oportunidades" (`opportunities/entity/_EntityOpportunitiesPanel`): abiertas con etapa y próximo paso, cerradas colapsadas, "Nueva oportunidad" (`_OpportunityFormDialog` con `target` fijo; requiere create). Tocar una abre `_OpportunitySheet`; al guardar o cerrar el panel se hace `router.refresh()` para actualizar la ficha.
- **Historial.** El selector "Todas / <oportunidad>" (`followup/components/_OpportunityFilter`) filtra en el cliente las actividades ya cargadas por `opportunityId` (el filtro de servidor `getEntityFollowup(target, { opportunityId })` lo usa el panel de la oportunidad). Los diálogos de Actividad, Compromiso y Correo reciben las oportunidades **abiertas** y, si hay una oportunidad elegida en el selector, se abren con ella.
- **Presupuesto.** `_QuoteForm` suma el campo opcional "Oportunidad" (`quotes/create/components/_QuoteOpportunityField`) cuando hay lead o cliente elegido. Sus opciones vienen de `getOpportunitiesForQuote(target, currentOpportunityId?)` (`quotes/create/helpers.server.ts`: `commercial.quotes` view y, sin redirigir, `commercial.opportunities` view; devuelve `null` si no puede verlas y el campo se oculta). Lista las abiertas del destinatario más la ya vinculada al editar; se limpia al cambiar de destinatario. `createQuote`/`updateQuote` validan la pertenencia con `assertOpportunityOwner`.

- Gancho para el panel lateral: `_Board` recibe `onOpen(id)`; sin él las tarjetas no son clicables.


### Abonos y renovaciones (Fase 3): servidor

- Feature `src/modules/commercial/features/subscriptions`: `createSubscription`, `updateSubscription`, `reactivateSubscription`, `cancelSubscription`, `deleteSubscription` (permiso `commercial.subscriptions`) y `getClientSubscriptions`.
- `ensureRenewalOpportunities(companyId)` (`src/shared/lib/followup/renewals.server.ts`): crea la oportunidad "Renovación — <abono> <año>" de cada abono ACTIVE que vence dentro de `RENEWAL_NOTICE_DAYS` (30) días y arranca la secuencia RENEWAL. Idempotente (índice único `subscriptionId + renewalOfEndDate`), sin permisos, nunca lanza. Se llama al cargar el tablero, Seguimiento, el widget del dashboard, la ficha del cliente y al crear/editar un abono.
- `closeRenewal`: dentro de la transacción de `changeOpportunityStage`. Ganada extiende el abono un período (respeta el aniversario; monto/moneda del presupuesto vigente o monto de la oportunidad) y registra `SUBSCRIPTION_RENEWED`; perdida lo deja NOT_RENEWED y registra `SUBSCRIPTION_NOT_RENEWED`. Ambas detienen las secuencias del abono. Dar de baja un abono (`cancelSubscription`) cierra su renovación abierta como perdida (motivo Otro): `closeRenewal` no la toca porque el abono ya no está ACTIVE. La oportunidad de renovación no se puede eliminar (`deleteOpportunity`).
- `updateSubscription` solo guarda campos y nunca cambia el estado (en un abono cerrado no aplica lógica de renovación). Reactivar es explícito: `reactivateSubscription(id, endDate)` (permiso `update`) solo sobre NOT_RENEWED/CANCELLED, exige un vencimiento posterior al anterior (el período arranca en el vencimiento anterior), mueve la renovación abierta si la hay y revisa renovaciones.
- `closeRenewal` es idempotente: solo actúa si el abono está ACTIVE y la oportunidad renueva su vencimiento vigente (`renewalOfEndDate` = `endDate`); reabrir y volver a ganar, o cerrar una renovación vieja, no tocan el abono.

- **Reglas de la renovación** (decisiones de la Fase 3): la oportunidad nace en etapa Contacto, con `expectedCloseDate` = vencimiento y `renewalOfEndDate` = el vencimiento que renueva. Ganarla extiende el abono **un año** desde el vencimiento anterior, o tantos años como hagan falta para que quede ≥ hoy; perderla lo deja NOT_RENEWED. Editar un abono nunca lo reactiva (solo guarda campos); reactivar es el botón explícito «Reactivar», que pide un nuevo vencimiento. Un abono no genera facturas: la facturación sigue igual que antes.
- `ensureRenewalOpportunities` se llama desde: tablero (`getBoard`), Seguimiento (`getFollowupPageData`), widget del dashboard, ficha del cliente y alta/edición/reactivación de abonos.

### Abonos y renovaciones (Fase 3): pantallas

- **Pestaña "Abonos"** de la ficha del cliente (`clients/[id]?tab=subscriptions`, solo con `commercial.subscriptions` view): `SubscriptionsTab` (server, `getClientSubscriptions`) → `_SubscriptionsSection` (client). Lista nombre, monto con moneda, vencimiento, estado (`subscriptionStatusLabels`; si `overdue`: «Vencido — en renovación») y el enlace «Ver renovación» (`/opportunities?open=<id>`). Acciones según permiso: Nuevo abono (create), Editar (update; en un abono cerrado solo guarda los campos), Reactivar (update; solo NOT_RENEWED / CANCELLED; pide el nuevo vencimiento y llama `reactivateSubscription`), Dar de baja y Eliminar (delete, con AlertDialog; eliminar falla si el abono tuvo renovaciones).
- **Seguimiento → «Abonos por vencer»**: `FollowupOverview.subscriptionsDue` (`getFollowupOverview`): abonos ACTIVE con vencimiento en [hoy, hoy + `RENEWAL_NOTICE_DAYS`] o ya vencidos con renovación abierta, por vencimiento; los NOT_RENEWED no entran. La sección exige `commercial.subscriptions` view (`getFollowupPageData` la vacía sin el permiso).
- **Oportunidades de renovación**: `OpportunityCard.isRenewal` (`subscriptionId != null`) muestra la insignia «Renovación» en la tarjeta del tablero y en el panel.

### Reportes Comerciales (Fase 3)

**Reglas puras** en `src/shared/lib/followup/report-rules.ts` (períodos, comparación, catálogo `INDICATORS`, `sumByCurrency`, `average`, `rate`, `countSalesActions`); **servidor** en `crm-reports/queries.server.ts` (`getCrmReport`, `getIndicatorDetail`, permiso `commercial.crm-reports` view) y `indicators.server.ts` (`loadPeriodData` / `loadSnapshotData` con `select` mínimos y `computePeriodIndicator` / `computeSnapshotIndicator`). Constantes: `REPORT_TREND_MONTHS = 6`, `OPPORTUNITY_STALLED_DAYS = 14`.

Decisiones que fijan el significado de los números:

- **Períodos**: `this_month` (por defecto), `last_month`, `this_quarter`, `this_year`, `range`; días argentinos, extremos inclusive. La comparación es contra el período anterior de igual largo (calendario para mes/trimestre/año; para un rango, los mismos días inmediatamente antes). Los indicadores `snapshot` (bloque Sin seguimiento) son una foto de hoy: no dependen del período ni comparan.
- **Monto ganado / renovado** usa el **monto que muestra el tablero** (último presupuesto enviado o aceptado de la oportunidad; si no, el monto manual) y devuelve **una línea por moneda** (ARS / USD), nunca sumadas.
- **Porcentajes en 0–100** (`close_rate`), promedios y tasas sin base devuelven `null` (se muestra «—»).
- **Acciones por negocio ganado**: solo acciones manuales, mails enviados y presupuestos enviados con `opportunityId` de esa oportunidad hasta su `closedAt`; las acciones sin etiquetar no se reparten. **Acciones por lead convertido** cuenta por `leadId` hasta `convertedAt` (puede repetir acciones con el anterior).
- **Polaridad de la variación** (`deltaTone`): en `lost`, `renewals_lost`, `days_to_win`, `actions_per_won` y `actions_per_conversion` bajar es bueno.
- Visibilidad: leads REJECTED / INACTIVE / eliminados no cuentan (`visibleFollowupWhere`).

Ruta `/dashboard/company/commercial/crm-reports` (permiso `commercial.crm-reports` view; ítem en el grupo Reportes del sidebar). Código en `src/modules/commercial/features/crm-reports/`:

- `CrmReports.tsx` (server, `PermissionGuard`) → `components/_ReportsView.tsx`: período (`_PeriodPicker`), tarjetas por bloque (`_IndicatorCard`: Acción / Sin seguimiento / Resultados / Eficiencia), diálogo `_IndicatorPickerDialog` y detalle en `_IndicatorDetailSheet` (Sheet, pantalla completa en mobile) con la tendencia de 6 meses en `_TrendBars` (divs, sin librería de gráficos).
- Datos con `useQuery`: `['crm-report', preset, range, indicators]` y `['crm-report-detail', id, preset, range]`, sobre `getCrmReport` / `getIndicatorDetail`.
- Indicadores elegidos: `useReportPreferences(companyId)` (`useSyncExternalStore` + `localStorage`, clave `crm-report-prefs-<companyId>`); lectura/validación pura en `report-preferences.ts` (inválido o vacío → indicadores por defecto, descarta ids desconocidos).
- Formato (`indicator-format.ts`): variación `+3` / `−2` / `=` solo en indicadores de período; promedios y tasas con 1 decimal, `—` sin base; dinero con una línea por moneda.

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
| Reportes Comerciales (CRM) | `/company/commercial/crm-reports` (ver [Reportes Comerciales (Fase 3)](#reportes-comerciales-fase-3)) |

Todos los reportes de ventas, compras e impositivos incluyen solo comprobantes `CONFIRMED`, `PAID` y `PARTIAL_PAID` (nunca borradores ni anulados). Las notas de crédito se guardan en positivo: se listan en negativo y restan de los totales con `signedVoucherAmount()` (`shared/utils/share.ts`). Es el mismo criterio que la Posición Mensual de IVA de Contabilidad.

Los reportes por cliente y por proveedor muestran la columna "Participación" y una torta de participación (`shared/components/common/_SharePieChart.tsx`).
