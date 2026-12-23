# Ajuste por redondeo en órdenes de pago y recibos de cobro

Fecha: 2026-12-23 · Estado: borrador para aprobación

## Intención

Con los resúmenes bancarios leídos con AI, los pagos y cobros se generan a partir del movimiento real del banco. El banco trae montos redondeados (ej. transferencia de **$86.025**) y la factura tiene un pendiente con centavos (**$86.024,92**). Hoy la OP o el recibo no se puede guardar: el validador exige que facturas = pagos + retenciones al centavo. Hay que imputar la factura completa y registrar la diferencia como ajuste por redondeo.

## Objetivos

- La OP y el recibo de cobro aceptan una diferencia de **hasta $1 (inclusive), en los dos sentidos**, entre el total imputado (facturas/gastos) y pagos + retenciones.
- La factura o el gasto queda **saldado por completo**: el ítem imputa el pendiente entero (86.024,92) y la diferencia (-0,08) queda como ajuste del documento.
- La diferencia se ve en el formulario, el detalle y el PDF como "Ajuste por redondeo".
- El asiento contable lleva la diferencia a una cuenta configurable **"Diferencias por redondeo"**.

## No objetivos

- Diferencias mayores a $1: siguen bloqueadas igual que hoy (descuentos, errores o pagos parciales no se esconden como redondeo).
- No se cambia la lógica de estado de facturas (PAID / PARTIAL_PAID): ya se calcula con la suma de los ítems imputados.
- No se generan ND/NC por el redondeo.
- Las OP de devolución a socio (`partnerRepaymentSchema`) quedan fuera.

## Antigoles

- Que un ajuste de redondeo deje un asiento descuadrado o se confirme sin cuenta contable.
- Que el usuario tenga que hacer pasos extra cuando la diferencia es de centavos.

## Enfoques considerados

- **A. Ajuste automático (elegido).** Si |imputado − (pagos + retenciones)| ≤ $1, el sistema calcula el ajuste, lo guarda en el documento y lo muestra. Sin clics extra, que es lo que pide el flujo con AI.
- B. Renglón de ajuste manual (como una retención), con tope de $1. Más control explícito, pero agrega un paso en cada OP y el sistema igual tiene que validar lo mismo.
- C. Imputar solo lo pagado y saldar el resto con otro proceso. Descartado: deja facturas con centavos pendientes o necesita un segundo documento.

## Diseño

### Convención de signo

`roundingAdjustment = totalImputado − (pagos + retenciones)`, en pesos y con signo.

- **Negativo** → la empresa pagó/cobró de más que lo imputado.
- **Positivo** → la empresa pagó/cobró de menos.

En el recibo, el "total imputado" es el mismo que usa hoy el validador: `receiptTotal(items)` (incluye diferencias de cambio a favor que van a ND).

### Datos

- `PaymentOrder.roundingAdjustment Decimal(15,2) @default(0)` (`rounding_adjustment`).
- `Receipt.roundingAdjustment Decimal(15,2) @default(0)`.
- `AccountingSettings.roundingDifferencesAccountId String?` (cuenta de resultado "Diferencias por redondeo"), con relación a `Account`.
- `totalAmount` de la OP o recibo sigue siendo el total imputado (lo que cancela la cuenta corriente). Migración Prisma.

### Validación (`treasury/shared/validators.ts`)

- Constante compartida `ROUNDING_TOLERANCE_CENTS = 100` y helper puro `computeRoundingAdjustment(itemsCents, paymentsCents, withholdingsCents)` que devuelve el ajuste en centavos o `null` si supera la tolerancia. Usar el mismo helper en el schema, el formulario y el server (OP y recibo).
- `createPaymentOrderSchema` y `createReceiptSchema`: el `.refine` pasa a aceptar |diferencia| ≤ 100 centavos. Mensaje: "La diferencia entre facturas y pagos + retenciones supera $1 de redondeo".
- Se mantiene la excepción actual: sin pagos ni retenciones el documento es válido (se vincula después a un movimiento) y el ajuste es 0.
- El server **recalcula** el ajuste; no confía en un valor enviado por el cliente.

### Acciones (crear, editar, confirmar)

- Crear y editar OP (`payment-orders/actions.server.ts`, ~L339 y ~L1213) y crear recibo (`receipts/actions.server.ts`, ~L198): calcular y guardar `roundingAdjustment`. En el recibo, el chequeo de server `covered !== totalAmount` (~L205) pasa a usar el helper con tolerancia.
- Hoy los recibos no se pueden editar: `_EditReceiptModal` muestra "próximamente" y no hay acción de update. No se agrega edición.
- `createPaymentOrder` hoy **no** valida el schema en el server, a diferencia de `createReceipt`. Hay que agregar en create y update de OP la validación de totales con el helper, para que el server recalcule el ajuste y rechace diferencias mayores a $1.
- **Confirmar:** el bloqueo por cuenta faltante aplica **solo cuando el documento va a generar asiento**: la empresa tiene la contabilidad configurada (`AccountingSettings` existe) y está la cuenta de Proveedores (OP) o Clientes (recibo). En ese caso, si `roundingAdjustment ≠ 0` y falta `roundingDifferencesAccountId`, se rechaza con "Configurá la cuenta de Diferencias por redondeo en Contabilidad → Configuración para confirmar documentos con ajuste por redondeo". *(Decisión de diseño: hoy confirmar nunca depende de la contabilidad. El chequeo coincide con la condición de los armadores de asiento, que no miran `activeModules`; una empresa sin configuración contable no genera asiento y no se bloquea.)*
  - Sin contabilidad: el ajuste se guarda y se muestra igual, y no se genera asiento, como hoy.
  - Con ajuste 0 no se exige nada: las empresas existentes no se ven afectadas.
  - El chequeo se hace **antes** de crear el asiento, como validación propia del confirm. No puede depender de la generación del asiento, porque hoy `confirmPaymentOrder` (~L779) y `confirmReceiptOrThrow` (~L613) atrapan y solo loguean los errores del asiento salvo "período cerrado".
- Los flujos donde la OP o el recibo se arma desde un movimiento bancario (resumen con AI, "generar documento desde movimiento") usan el mismo validador y heredan el comportamiento sin cambios propios.

### Asientos (`accounting/features/integrations/commercial/index.ts`)

- **OP:** Debe Proveedores `totalAmount`; Haber Banco/Caja por pagos y Haber Retenciones (como hoy). Si ajuste < 0 (pagó de más), **Debe** Diferencias por redondeo |ajuste|. Si ajuste > 0 (pagó de menos), **Haber** Diferencias por redondeo.
  - Ej.: Debe Proveedores 86.024,92 + Debe Redondeo 0,08 = Haber Banco 86.025.
- **Recibo:** Haber Clientes `totalAmount`; Debe medios de cobro y retenciones. Si ajuste < 0 (cobró de más), **Haber** Diferencias por redondeo. Si ajuste > 0 (cobró de menos), **Debe** Diferencias por redondeo.
- Anular: el contraasiento actual ya invierte todas las líneas, incluida la de redondeo.

### Configuración contable

- Nuevo campo "Diferencias por redondeo" en `accounting/features/settings` (`integration-schema.ts` + `_CommercialIntegrationForm.tsx`), junto a las otras cuentas de integración.

### UI

- **Formularios de OP (crear y editar) y de recibo (crear)** (`_CreatePaymentOrderModal.tsx`, `_CreateReceiptModal.tsx`): en el resumen de totales, si 0 < |diferencia| ≤ $1 se muestra "Ajuste por redondeo: $X" en tono neutro/ámbar en lugar del error rojo, y el botón Guardar queda habilitado. Si la diferencia supera $1, sigue como hoy (rojo, botón deshabilitado).
- **Detalle** (`_PaymentOrderDetailModal.tsx`, `_ReceiptDetailModal.tsx`) y **PDF** de OP (y de recibo si tiene): renglón "Ajuste por redondeo" cuando ≠ 0.
- Los modales de creación ya superan 1.100 y 870 líneas: el bloque de totales nuevo va a un componente aparte (ej. `_DocumentTotalsSummary`) en vez de agrandar el modal.
- Decimal → `Number()` en todos los returns que incluyan `roundingAdjustment`.

### Permisos

Sin permisos nuevos: el ajuste es parte de crear, editar y confirmar OP y recibos (`commercial.treasury.*` existentes). La cuenta se configura con el permiso actual de configuración contable.

## Tests

- Unit: `computeRoundingAdjustment` (0, ±0,08, ±1,00 en el borde, ±1,01 rechazado); schemas de OP y recibo.
- Server: crear y confirmar OP y recibo con ajuste (con cuenta configurada, sin cuenta → rechazo, y empresa sin contabilidad → confirma sin asiento); asiento balanceado en ambos sentidos para OP y recibo; la factura queda PAID con ajuste.
- El repo no tiene carpeta `cypress/`: el caso de punta a punta (OP con transferencia de 86.025 contra factura de 86.024,92 → se guarda, confirma y la factura queda PAID) se cubre con tests de server en vitest.

## Documentación

- `docs/modules/` de tesorería y `docs/architecture/data-model.md` (campos nuevos).
- Guía de usuario de Tesorería y de Configuración contable: qué es el ajuste por redondeo, el tope de $1 y la cuenta a configurar.

## Queda para el implementador

- Nombre exacto del componente de totales y su ubicación.
- El PDF de recibos existe (`receipts/shared/pdf/`): lleva el mismo renglón que el de OP.
