# Presupuestos: líneas a consumo, versiones y pendientes al facturar — Diseño

Fecha: 2026-12-08 · Parte 3 de 3 (1: documentos y cotizaciones del cliente, PR #22 · 2: facturación en dólares, PR #24)

## Intención

Codecontrol cotiza servicios como el de Alphataco para Grúas Meyro:

- abono de USD 560/mes por 12 meses (cantidad vendida: 12);
- implementación USD 450 en 2 cuotas de USD 225 (cantidad: 2);
- adicionales por hora a USD 45 / 65 / 80 que **se facturan según se consumen** (sin cantidad fija).

Hoy un presupuesto solo admite líneas con cantidad, queda congelado al enviarse y solo se factura entrando al presupuesto. Se necesita:

1. **Líneas a consumo**: sin cantidad, se facturan las veces y cantidades que haga falta al precio del presupuesto.
2. **Versiones**: sobre un presupuesto aceptado, agregar cantidad a un ítem (renovar los siguientes meses del abono) y cambiar el precio de un ítem, guardando la versión anterior como historial. La versión nueva **queda aceptada directamente** (la actualización se acordó con el cliente por fuera); se registra quién y cuándo.
3. **Pendientes al facturar**: al crear una factura para un cliente, ver y agregar los ítems pendientes de sus presupuestos aceptados, de uno o varios presupuestos.

## Metas

- Cargar el presupuesto real de Meyro tal cual (fijas + a consumo) y facturarlo mes a mes.
- Renovar el abono agregando cantidad, con precio nuevo si corresponde, sin crear otro presupuesto.
- Que lo facturado de cada línea sea confiable: se descuenta al **confirmar** la factura y se devuelve si la factura **se anula**.

## No metas

- **Precios con vigencia por fecha** (precio X desde una fecha hasta la próxima actualización): feature futura. El diseño de versiones no debe impedirla, pero no la implementa.
- Agregar o quitar líneas en una versión (solo cantidad y precio de líneas existentes). Para servicios nuevos, un presupuesto nuevo.
- Reducir cantidad en una versión.
- Que una NC devuelva cantidad al presupuesto.
- Remitos (entregas) desde presupuestos: no cambian.
- Facturar presupuestos en EUR/GBP (la factura solo admite Pesos/Dólares).

## Anti-metas

- Facturar dos veces la misma cuota sin que el sistema lo note (líneas fijas no pueden pasarse de la cantidad vendida al confirmar).
- Perder lo que se cotizó originalmente: cada versión anterior queda consultable.
- Romper el flujo actual "Facturar" desde el detalle del presupuesto.

## Enfoques considerados

**Versiones**

- **A) Copia de la versión anterior (elegido).** El presupuesto sigue siendo uno; suma `version`. Al versionar se guarda una copia (snapshot) de las líneas y totales de la versión actual, con fecha, usuario y motivo, y se actualizan cantidad/precio en las mismas líneas. Lo facturado sigue apuntando a las mismas líneas.
- B) Un presupuesto nuevo por versión con el anterior "reemplazado": hay que mover facturado, adjuntos y vínculos; más frágil.
- C) Precios con vigencia por línea: es la base de la feature futura; hoy sería construir de más.

**Cuenta de lo facturado**

- **A) Cada línea de factura guarda de qué línea de presupuesto viene (elegido)**: el servidor suma lo facturado al confirmar y lo resta al anular, en la misma transacción. Mismo patrón que compras (`PurchaseInvoiceLine.purchaseOrderLineId`, `confirmPurchaseInvoice` / anulación).
- B) Extender el mecanismo actual (`updateQuoteAfterInvoice`, llamado desde el navegador al crear el borrador): descuenta en borrador, no devuelve al anular, un solo presupuesto por factura.

## Diseño

### Datos

- `QuoteLine.billingMode` enum `QuoteLineBillingMode { FIXED, CONSUMPTION }` default `FIXED`.
  - Línea a consumo: `quantity = 0`, `subtotal = vatAmount = total = 0`; el precio vive en `unitPrice` (con descuento por línea si lo hubiera). `invoicedQty` acumula lo facturado (informativo, sin tope).
- `Quote.version Int @default(1)`.
- `QuoteVersion` (nuevo): `id`, `quoteId` (FK cascade), `version Int` (la versión que **se reemplazó**), `lines Json` (snapshot: por línea id, productId, description, billingMode, quantity, unitPrice, vatRate, descuentos, subtotal, vatAmount, total, invoicedQty), `subtotal`, `vatAmount`, `total`, `reason String?`, `createdBy`, `createdAt`; `@@unique([quoteId, version])`.
- `SalesInvoiceLine.quoteLineId String? @db.Uuid` → `QuoteLine` (onDelete SetNull) + índice.

### Totales del presupuesto

Solo suman las líneas fijas. Las líneas a consumo no suman (no hay cantidad). Tras una versión, los totales se recalculan con cantidades y precios vigentes (decisión mía: el total refleja la versión actual; los totales anteriores quedan en cada `QuoteVersion`).

### Formulario de presupuesto

Por línea, un selector **Fija / A consumo**. A consumo oculta cantidad y muestra el precio como "por unidad" (ej. por hora). Validación: fijas con cantidad > 0; a consumo sin cantidad. Debe haber al menos una línea (de cualquier tipo).

### Detalle y PDF del presupuesto

- Línea a consumo: columna cantidad "Según consumo", total "—"; en detalle muestra lo facturado acumulado ("Facturado: 37 h").
- Encabezado con la versión cuando es > 1 ("v2").
- Sección **Historial de versiones** en el detalle: versión, fecha, usuario, motivo y qué cambió (cantidad y precio antes → después, por línea). Ver las líneas de una versión anterior desde el snapshot.

### Nueva versión (enmienda)

- Acción **"Nueva versión"** en presupuestos **Aceptados o Completados**. Permiso `commercial.quotes` / `update`.
- Modal: por cada línea, **cantidad a agregar** (solo fijas, ≥ 0) y **precio nuevo** (≥ 0); **motivo** opcional. Al menos un cambio.
- Servidor (una transacción): guarda `QuoteVersion` con el estado actual, aplica cambios, recalcula subtotales/totales de líneas y del presupuesto, `version + 1`, estado **ACCEPTED** y borra la marca de "finalizado a mano". Después corre la regla de completado automático: si no queda nada pendiente y no hay líneas a consumo (ej. solo se cambió un precio de algo ya facturado), queda Completado. *(Decisión mía: una versión siempre reabre; el completado automático decide si vuelve a cerrar.)*
- El precio nuevo rige para lo que se facture de ahí en adelante; las facturas ya emitidas no cambian (guardan su propio precio).
- Se puede adjuntar el PDF actualizado en la sección de adjuntos (ya existe, parte 1).

### Finalizar

Acción **"Finalizar"** en presupuestos Aceptados: pasa a **COMPLETED** aunque queden pendientes (cierra la relación; las líneas a consumo dejan de ofrecerse). Confirmación con AlertDialog. Permiso `commercial.quotes` / `update`. Una nueva versión reabre (ver "Nueva versión").

### Vencimiento

Hoy `checkExpiredQuotes` y `getQuoteById` pasan a EXPIRED los presupuestos **Enviados y Aceptados** cuya fecha de vencimiento pasó. La fecha de vencimiento es la validez de la oferta: **solo vencen los Enviados**; un presupuesto Aceptado no vence más (si no, un abono de 12 meses aceptado con validez de 15 días dejaría de poder facturarse). *(Decisión mía; cambia el comportamiento actual.)* Los presupuestos que ya quedaron EXPIRED estando aceptados no se tocan automáticamente; una nueva versión no aplica a EXPIRED.

### Descuentos al facturar por partes

- Descuento **porcentual** de la línea: pasa igual a cada factura.
- Descuento en **importe** de una línea fija: se prorratea por la cantidad facturada (`importe × cantidad facturada / cantidad vendida`, redondeado a centavos). *(Decisión mía: hoy se copia entero en cada factura.)*
- Líneas **a consumo**: solo admiten descuento porcentual (el formulario no ofrece importe).
- **Descuento global** del presupuesto: no pasa a las facturas (igual que hoy); el panel de pendientes avisa "Este presupuesto tiene un descuento global de X que no se traslada". Los totales del presupuesto lo aplican solo sobre las líneas fijas.

### Pendiente de facturar

- Fija: `cantidad − facturado` (si > 0).
- A consumo: siempre disponible mientras el presupuesto esté Aceptado.
- Completado automático: un presupuesto pasa a COMPLETED cuando **no tiene líneas a consumo** y todas sus fijas están facturadas completas. Si se anula una factura y vuelve a haber pendiente, vuelve a ACCEPTED (solo si se había completado automáticamente por facturación; uno Finalizado a mano queda Completado). Para distinguirlo: decisión del builder (p. ej. `Quote.closedManually` o fecha de cierre).

### Facturar: panel de pendientes en el formulario de factura

- Al elegir cliente (modo crear y editar borrador), una tarjeta **"Pendiente de presupuestos aceptados"** lista las líneas facturables de sus presupuestos ACCEPTED: presupuesto (número, versión), descripción, precio, pendiente ("8 de 12" / "a consumo"). Botón **Agregar** por línea.
- Agregar crea una línea de factura con `quoteLineId`, producto, descripción, alícuota, descuentos del presupuesto y precio convertido a la letra (`quoteLineToInvoicePrice`, parte 2; incluye pasar a IVA incluido en B). Cantidad: el pendiente (fijas) o vacía (a consumo, se carga lo consumido).
- Moneda: si la factura no tiene líneas, toma la moneda del presupuesto (Pesos/Dólares). Si ya tiene líneas en otra moneda, no se permite agregar (mensaje). Líneas de presupuestos EUR/GBP se muestran deshabilitadas ("moneda no admitida").
- La misma línea de presupuesto no se agrega dos veces a la misma factura.
- El flujo actual "Facturar" desde el detalle del presupuesto pasa a usar el mismo mecanismo: las líneas llevan `quoteLineId` y se deja de llamar a `updateQuoteAfterInvoice` desde el navegador.

### Servidor: crear, confirmar y anular facturas

- `createInvoice`/`updateInvoice` aceptan `quoteLineId` por línea y validan: la línea es de un presupuesto **de la empresa, del mismo cliente y Aceptado**; para fijas, cantidad ≤ pendiente. Error claro si no.
- `confirmInvoice` (solo facturas, no ND/NC): en la transacción, vuelve a validar que el presupuesto siga **Aceptado** y cantidad ≤ pendiente (otro borrador pudo facturarla antes), suma `invoicedQty` y recalcula estado de los presupuestos tocados. Si el presupuesto ya no está Aceptado (finalizado o vencido), la confirmación falla con un mensaje que nombra el presupuesto: "quitá esa línea o reabrí el presupuesto con una nueva versión". `updateInvoice` valida igual al guardar. *(Decisión mía: Finalizar corta la facturación de verdad.)*
- Precio, descripción y descuento de una línea traída de un presupuesto se pueden editar en la factura (como hoy); el servidor solo controla presupuesto, cliente, estado y cantidad. Un borrador armado antes de una nueva versión conserva el precio con que se cargó. *(Decisión mía.)*
- `cancelInvoice` de una factura confirmada: resta `invoicedQty` de sus líneas vinculadas y recalcula estado.
- Facturas existentes sin `quoteLineId`: no se tocan (sus cantidades ya se sumaron con el mecanismo viejo al crear el borrador).

## Restricciones

- Reglas del repo (CLAUDE.md): checkPermission en cada action, Decimal→Number al cliente, `_` en client components, AlertDialog, moment, logger, componentes < 200 líneas (el formulario de factura ya es grande: el panel va en su propio componente).
- Migración solo aditiva; presupuestos existentes quedan `version 1` y líneas `FIXED`.
- Construye sobre la parte 2 (formulario de factura con moneda, `quoteLineToInvoicePrice`): rama desde `feat/usd-invoicing`.

## Lo que queda al builder

- Nombres de componentes y archivos, forma exacta del snapshot JSON, UI del historial.
- Cómo se distingue "Finalizado a mano" de "Completado por facturación".
- Lógica pura con tests: pendiente por línea, estado de completado, validación de enmienda, armado del snapshot y del "qué cambió", totales sin líneas a consumo, validación de línea de factura contra línea de presupuesto.
