# Facturación en pesos de cotizaciones en dólares y diferencia de cambio

**Fecha:** 2026-12-08 · **Tamaño:** proyecto · **Parte 2 de 3** (la 1 son adjuntos de
presupuestos y documentos de clientes, PR #22; la 3 son ítems "por consumo").

## Intención

Codecontrol cotiza en USD (ej. "Alphataco Fundadores" a Grúas Meyro: USD 560/mes +
USD 450 de implementación en 2 cuotas de USD 225, + IVA 21%) y cobra en pesos al dólar
billete vendedor del BNA. Hoy el sistema factura siempre en pesos y, al facturar un
presupuesto en USD, copia los precios tal cual (USD 560 → $560). La parte 2 hace que el
circuito refleje cómo trabajan:

- **La factura** se emite en pesos al tipo de cambio **del día de emisión**.
- **El cliente paga** al tipo de cambio **del día de pago**.
- **Si hay diferencia a favor de Codecontrol** → Nota de Débito por diferencia de cambio.
  **Si es a favor del cliente** → Nota de Crédito.
- El usuario eligió que **el sistema genere la ND/NC en el mismo paso del recibo**
  (no emitirla a mano antes).

### Ejemplo que debe funcionar

Cuota 1 de implementación: USD 225 + IVA = USD 272,25 (Grúas Meyro SAS → Factura A).
1. Factura A al TC 1.000 → $272.250 (neto $225.000 + IVA $47.250). Guarda USD 272,25 y TC 1.000.
2. El cliente transfiere al TC 1.050 → $285.862,50.
3. Recibo: se imputan $272.250 a la factura y la diferencia $13.612,50 va a una **ND A**
   generada automáticamente (neto $11.250 + IVA $2.362,50), vinculada a la factura, que el
   mismo recibo cubre. Total del recibo: $285.862,50.
4. Si el TC de pago fuera 950: el cliente transfiere $258.637,50; el recibo imputa
   **$258.637,50** a la factura y el sistema genera una **NC A** por $13.612,50 (neto $11.250 +
   IVA $2.362,50) aplicada a la factura, que queda cancelada. Total del recibo: $258.637,50.

En Factura B el mismo caso da los mismos pesos: el sistema trata los precios de B como IVA
incluido (Ley 27.743), así que al facturar en B convierte el neto en USD a precio con IVA.

## Objetivos

1. Facturas con **moneda de referencia USD**: precios cargados en USD, tipo de cambio de
   emisión, líneas convertidas a pesos. A ARCA se informa en pesos (`PES`, cotización 1), como hoy.
2. Facturar un presupuesto en USD genera una factura con referencia USD y sus precios en USD.
3. En el recibo, para cada factura con referencia USD: tipo de cambio de cobro, USD que se
   cancelan y diferencia de cambio calculada.
4. Al confirmar el recibo, el sistema genera la ND (diferencia positiva) o NC (negativa),
   confirmada, vinculada a la factura y al recibo, lista para pedir CAE.
5. Poder pedir el CAE de comprobantes ya cobrados (hoy solo se puede con estado Confirmado).

## No objetivos

- Facturar en USD ante ARCA (`MonId DOL`). Ustedes facturan en pesos.
- Cuenta contable propia "Diferencias de cambio": la ND/NC usa la cuenta de Ventas como
  cualquier comprobante de venta. Se puede agregar después sin rehacer nada.
- Reporte de diferencias de cambio (se puede armar después filtrando estas ND/NC).
- Otras monedas que no sean USD (el modelo guarda la moneda, la UI solo ofrece Pesos / Dólares).
- Diferencia de cambio en compras / órdenes de pago.
- Anticipos o cobros "a cuenta" en recibos.
- Traer el tipo de cambio automáticamente de internet.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que la factura en pesos no coincida con lo que se informa a ARCA.
- Que el usuario tenga que hacer cuentas a mano para la ND/NC.
- Que el saldo en cuenta corriente quede con centavos colgados después de cobrar todo.

## Enfoques considerados

- **A. Datos en factura y recibo (elegido).** Factura: moneda de referencia, TC de emisión,
  total en USD. Ítem de recibo: TC de cobro, USD cancelados, diferencia. La ND/NC se genera al
  confirmar el recibo y queda vinculada a factura y recibo.
- B. Igual que A + tabla propia de "diferencias de cambio". Facilita un reporte, pero es otra
  tabla a mantener sincronizada; el reporte sale igual con A.
- C. Facturar en USD ante ARCA. Descartado: facturan en pesos.

## Diseño

### Modelo de datos (una migración, solo agrega columnas)

`SalesInvoice`:
- `currency Currency @default(ARS)` — moneda de referencia (`ARS` = factura común).
- `exchangeRate Decimal(18,6)?` — TC de emisión (obligatorio si `currency != ARS`).
- `foreignTotal Decimal(15,2)?` — total del comprobante en la moneda de referencia.
- `generatedByReceiptId String? @db.Uuid` → `Receipt` (ND/NC generada por un recibo;
  `onDelete: SetNull`). Relación inversa `Receipt.generatedDocuments`.

`ReceiptItem` (solo cuando la factura tiene referencia USD):
- `exchangeRate Decimal(18,6)?` — TC de cobro.
- `foreignAmount Decimal(15,2)?` — USD que se cancelan con este cobro.
- `exchangeDifference Decimal(15,2)?` — pesos: `foreignAmount × (TC cobro − TC emisión)`,
  positivo o negativo.

### Reglas de cálculo

- **Factura en USD**: cada línea se carga con precio unitario en USD con la misma semántica que
  el formulario ya usa para la letra (A/C: neto; B: IVA incluido). El precio en pesos es
  `round(precioUSD × TC, 2)`; el resto del cálculo (descuentos, IVA, totales) es el de hoy,
  sobre los pesos. `foreignTotal` = `round(total en pesos / TC, 2)`.
- **Presupuesto → factura**: los precios del presupuesto son netos. Si la factura es B, el
  precio de la línea se convierte a IVA incluido (`neto × (1 + alícuota)`). *Esto corrige
  también el caso en pesos, que hoy copia el neto en una B.*
- **Pendiente en USD** de una factura = `foreignTotal` si no tiene cobros ni NC aplicadas;
  si no, `round(pendienteARS / TC emisión, 2)`.
- **Ítem de recibo en USD** (`USD` = USD que se cancelan):
  - `valorEmision` = `round(USD × TC emisión, 2)`; si `USD` = pendiente USD total, `valorEmision`
    = pendiente ARS exacto (evita centavos colgados).
  - `cobrado` = `round(USD × TC cobro, 2)` (pesos que efectivamente paga el cliente por esa factura).
  - `exchangeDifference` = `cobrado − valorEmision` (con signo).
  - Si la diferencia es **≥ 0**: `amount` (pesos imputados a la factura) = `valorEmision`; la
    diferencia se imputará a la ND generada.
  - Si es **< 0**: `amount` = `cobrado`; la NC por `|diferencia|` cubre el resto de la factura.
- **Total del recibo** (`totalAmount`, que usa el asiento contable): `Σ amount + Σ diferencias
  positivas` = lo que efectivamente paga el cliente.
- **Validación**: `totalAmount = Σ pagos + Σ retenciones`, en el navegador **y en el servidor**
  (`createReceipt` hoy no la valida).
- **Comprobante generado** (al confirmar el recibo, en la misma transacción):
  - Diferencia > 0 → ND; < 0 → NC por el valor absoluto; = 0 → nada.
  - Misma letra y punto de venta que la factura (`FACTURA_B` → `NOTA_DEBITO_B`/`NOTA_CREDITO_B`),
    `originalInvoiceId` = factura, `generatedByReceiptId` = recibo, `currency ARS`.
    **Fecha = día de confirmación del recibo** (es cuando se emite; además ARCA rechaza fechas
    fuera de su ventana y un recibo puede cargarse con atraso).
  - Líneas: una por cada alícuota de IVA presente en la factura, proporcional al neto de esa
    alícuota (precio de línea con la semántica de la letra: neto en A, IVA incluido en B); producto de servicio "Diferencia de cambio" (se crea por empresa si no existe,
    código `DIF-CAMBIO`). Descripción: `Diferencia de cambio s/ {factura} — USD {x} — TC {emisión} → {cobro}`.
    Para letra C (sin IVA discriminado) una sola línea por el total.
  - Se crea **confirmada** (número del punto de venta, asiento contable con
    `createJournalEntryForSalesInvoice`), sin CAE.
  - **ND**: se agrega un `ReceiptItem` del recibo por el importe de la ND → queda Cobrada.
  - **NC**: se crea la aplicación `SalesCreditNoteApplication` NC → factura por el importe
    (mismo mecanismo que `applySalesCreditNote`) → la factura queda Cobrada; la NC queda `PAID`.
- **Factura sin CAE**: si la factura es de un punto de venta con ARCA habilitado y todavía no
  tiene CAE, el recibo no se puede confirmar mientras tenga diferencia de cambio ≠ 0
  ("Pedí primero el CAE de la factura X"). La ND/NC necesita la factura autorizada como
  comprobante asociado. *(Mi decisión: en la práctica la factura ya se envió con CAE antes del cobro.)*
- **CAE**:
  - `requestCAE` acepta estados `CONFIRMED`, `PARTIAL_PAID` y `PAID`.
  - Informa el comprobante asociado (`CbtesAsoc`) también para las **ND** (hoy solo NC).
  - Su chequeo de permiso usa `commercial.sales-invoices`, que no existe; pasa a
    `commercial.invoices` (hoy solo funciona para owners/admins).

### Pantallas

- **Factura nueva / edición (borrador)**: selector **Moneda: Pesos / Dólares**. En Dólares
  aparece **Tipo de cambio** (obligatorio, > 0) y los precios de las líneas se cargan en USD;
  se muestran el total en USD y su equivalente en pesos. El TC se precarga con el `sellRate`
  de `ExchangeRate` (USD) de la fecha de emisión si existe; siempre editable.
- **Facturar desde presupuesto en USD**: la factura viene en Dólares con los precios del
  presupuesto; falta solo el TC.
- **Detalle y PDF de factura**: leyenda "Equivalente a USD {foreignTotal} — TC {exchangeRate}".
- **Recibo nuevo**: al agregar una factura con referencia USD, la fila muestra TC de emisión,
  pendiente en USD, y pide **TC de cobro** (precargado de `ExchangeRate` de la fecha del recibo
  si existe) y **USD a cancelar** (por defecto el pendiente). Muestra pesos a cobrar y la
  diferencia ("Se generará una Nota de Débito por $X" / "…Nota de Crédito por $X").
  Los totales del recibo incluyen la diferencia.
- **Detalle del recibo**: lista las ND/NC generadas con link.
- **Detalle de ND/NC generada**: "Generada por el recibo R-xxxx" con link.

### Anulación del recibo (`cancelReceipt`, ya existe)

- Si el recibo generó ND/NC **sin CAE**: se anulan junto con el recibo (reversión de su asiento
  con `reverseJournalEntryForDocument`, como se hace con el recibo; la aplicación de la NC se
  elimina) y la factura recalcula su estado.
- Si alguna **tiene CAE**: no se permite anular el recibo; el mensaje explica que primero hay
  que compensar ese comprobante con una NC/ND manual. *(Mi decisión: evita dejar documentos
  fiscales autorizados colgando de un cobro que ya no existe.)*

### Permisos

Sin permisos nuevos: facturas con `commercial.sales.invoices` (o el módulo que ya usan),
recibos con `commercial.treasury.receipts`. La ND/NC generada hereda el permiso del recibo
(quien puede confirmar el recibo genera el comprobante).

### Documentación y tests

- Guía de usuario (Comercial → Facturas y Tesorería → Recibos): facturar en dólares, cobrar
  con otro tipo de cambio, qué pasa con la ND/NC, anulación.
- `docs/modules/commercial.md` (flujo de ventas y recibos), `docs/architecture/data-model.md`.
- Tests unitarios (vitest) de la lógica pura: conversión de líneas USD→ARS y `foreignTotal`,
  pendiente en USD, cálculo del ítem de recibo (amount/diferencia, caso "pago total sin
  centavos colgados"), reparto de la diferencia por alícuota (21%, 21%+10,5%, letra C).

## Queda a criterio del implementador

- Ubicación exacta de la lógica pura y nombres de funciones.
- Cómo se muestra el selector de moneda dentro del formulario de factura (respetar < 200 líneas
  por componente extrayendo subcomponentes; el formulario actual ya supera el límite).
- Texto exacto de leyendas y mensajes.
