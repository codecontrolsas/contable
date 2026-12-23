# Resumen bancario con IA y órdenes de pago / recibos desde movimientos — diseño

Fecha: 2026-12-22 · Estado: para aprobar · Extiende la sección 5 de
`docs/superpowers/specs/2026-12-21-carga-de-comprobantes-con-ia-design.md` y revierte su no-objetivo
"Crear recibos u órdenes de pago a partir de renglones del banco".

## Por qué

1. Cargar el resumen del banco a mano es lento. Se quiere subir el PDF (o una foto) y que la IA lo lea.
2. Hoy, para pagar una factura o un gasto se hace una orden de pago (OP) y, al confirmarla, **crea** el
   movimiento bancario. Lo mismo con los recibos. Si además se cargan los movimientos del resumen (o del
   Excel), quedan duplicados; si no se cargan, el banco del sistema no refleja el resumen. Desde un
   movimiento existente no se puede generar la OP o el recibo que cancele facturas o gastos.

Éxito: el usuario sube el resumen del mes, revisa, aplica, y desde los movimientos que son pagos o cobros
genera las OP y los recibos **sin que el saldo del banco cambie dos veces ni se dupliquen asientos**.

## Decidido con el usuario

- Resúmenes de 3 o 4 hojas (hasta ~250 renglones). Un archivo por vez. No se convierten PDFs a imágenes.
- **Lectura por hoja con avance en pantalla** (opción A1).
- **Generar OP / recibo desde un movimiento** (B1), en renglones del resumen y en movimientos sueltos,
  incluidos los importados por Excel.
- **Al confirmar una OP o recibo de la forma habitual, ofrecer usar un movimiento existente** (B2).
- Cobros incluidos, con las mismas reglas que los pagos.
- **Movimiento con asiento propio:** al generar la OP/recibo se revierte el asiento del movimiento (1a).
- **Anticipos fuera de alcance** (2a): una transferencia que no cierra con facturas o gastos se pasa a una
  cuenta contable desde el movimiento.
- Nunca se cambia de modelo o proveedor sin autorización en pantalla. La configuración de IA es la de la
  empresa (`getCompanyDocumentAiConfig`).

## No-objetivos

- Anticipos y saldos a favor de proveedores o clientes (OP/recibo sin facturas, pago mayor a lo pendiente).
- Que la IA elija qué facturas cancela cada movimiento (sugerir proveedor o cliente sí; elegir facturas no).
- Una OP o recibo cubriendo varios movimientos desde el botón (sí puede pasar en B2 si la OP tiene varias
  formas de pago, cada una con su movimiento).
- Un movimiento repartido en varias OP o recibos.
- Procesamiento en segundo plano o colas.
- Ajustar automáticamente la diferencia entre el saldo del sistema y el del resumen.

## Anti-objetivos (sería un fracaso aunque "funcione")

- El saldo de la cuenta cambia dos veces por el mismo dinero.
- El banco queda acreditado/debitado dos veces en contabilidad (asiento del movimiento + asiento de la OP).
- Un movimiento queda tomado por dos documentos.
- Se usa otro modelo sin que el usuario lo autorice.

## Enfoques considerados

| | Lectura | Elegido |
|---|---|---|
| A1 | Por hoja: el navegador pide cada hoja, con avance; al final se unen y se controla el saldo. | ✅ |
| A2 | Una lectura en segundo plano, con aviso al terminar. Requiere cola de trabajos nueva. | |

| | Duplicados | Elegido |
|---|---|---|
| B1 | Botón "Generar orden de pago" / "Generar recibo" en el movimiento; la OP/recibo usa ese movimiento. | ✅ |
| B2 | Al confirmar una OP/recibo normal, ofrecer un movimiento existente que coincida. | ✅ |

## Diseño

### 1. Lectura del resumen por hoja

- Botón **"Cargar resumen"** en el detalle de la cuenta bancaria (permiso
  `commercial.treasury.bank-accounts` `create`). Deshabilitado sin configuración de IA, igual que en
  compras y ventas (`DocumentFromFileButton` o su equivalente).
- Al elegir el archivo (PDF o imagen, mismos límites de tamaño y tipo que las facturas) se sube una vez al
  storage bajo una clave de la empresa y se cuenta la cantidad de hojas (`unpdf`, ya instalado). Una
  imagen es una hoja. Máximo **8 hojas**; más que eso: "El resumen tiene N hojas; el máximo es 8".
- El navegador pide las hojas **de a una, en orden**, y muestra "Leyendo hoja 2 de 4". Cada pedido manda
  el archivo completo al proveedor (con caché del documento cuando el proveedor la soporta) y pide solo
  los renglones **que empiezan** en esa hoja. Así el modelo ve encabezados y columnas de la hoja 1, no se
  agrega una dependencia para cortar PDFs y cada pedido termina mucho antes de los 100 s del proxy.
  *(Mi decisión: separar en PDFs de una hoja con `pdf-lib` es la alternativa si el costo o la calidad no
  acompañan.)*
- Cada hoja devuelve: renglones (fecha, descripción, referencia, importe con signo, saldo del renglón si
  figura, CUIT/nombre de la contraparte si figura); y en la hoja que corresponda, banco, número de cuenta o
  CBU, período, saldo inicial y saldo final.
- **Falla una hoja:** se muestra el error y un botón "Reintentar hoja N". No se puede aplicar hasta tener
  todas. Si el proveedor rechaza la hoja y hay alternativa, se pide autorización igual que en facturas; la
  autorización vale para las hojas que faltan de **este** resumen.
- **Control de saldos:** saldo inicial + suma = saldo final. Si los renglones traen saldo parcial, se usa
  para marcar dónde se rompe la cuenta (probable renglón mal leído o faltante). Si no cierra, hay que
  corregir renglones o confirmar explícitamente (como dice la sección 5).
- La cuenta leída (número o CBU) se compara con la cuenta abierta; si no coincide, se avisa.

### 2. Revisión y aplicación

Se mantiene todo lo de la sección 5 (cruce por importe, sentido y ±5 días, "ya registrado", "ya cargado en
otro resumen", débito de cheque propio, transacción única que re-verifica, aplicación parcial, modelo
`BankStatement`). Se agrega el **destino** de cada renglón nuevo:

| Destino | Qué crea al aplicar |
|---|---|
| Cuenta contable (gasto bancario, impuesto, interés…) | Movimiento + asiento, como el movimiento manual. |
| **Pago a proveedor** (egresos) | Movimiento **sin asiento**, marcado "falta orden de pago". |
| **Cobro de cliente** (ingresos) | Movimiento **sin asiento**, marcado "falta recibo". |
| Sin asiento | Movimiento sin asiento (como hoy el Excel). |

- La IA sugiere el destino (p. ej. "TRANSF A 30-71234567-8" → pago a proveedor) y, si leyó un CUIT que
  existe como proveedor o cliente, lo propone. Editable.
- Después de aplicar, la pantalla lista los movimientos "falta orden de pago" / "falta recibo" con su botón
  para generarlos (sección 3).

### 3. Generar OP o recibo desde un movimiento (B1)

**Dónde:** en el menú de cada movimiento de la cuenta (y en la lista posterior a aplicar un resumen).
"Generar orden de pago" en egresos (`WITHDRAWAL`, `TRANSFER_OUT`, `DEBIT`); "Generar recibo" en ingresos
(`DEPOSIT`, `TRANSFER_IN`).

**Cuándo se puede ("movimiento libre"):** el movimiento es de la empresa, de una cuenta **en pesos**, no
está vinculado a OP ni recibo, no es de un cheque, y no lo tomó otra OP/recibo en borrador. Si tiene asiento
propio, se puede, con el aviso de la sección 5.

**Qué abre:** el formulario de OP (o recibo) de siempre, con:
- Fecha = fecha del movimiento.
- Proveedor / cliente sugerido si se conoce (CUIT leído), si no vacío.
- Una forma de pago **Transferencia** con la cuenta y el importe del movimiento, **bloqueada** (no se puede
  cambiar importe ni cuenta ni borrar). Se pueden agregar otras formas de pago y retenciones como siempre.
- El usuario elige facturas o gastos a cancelar como siempre.

**Al guardar:** la forma de pago queda vinculada al movimiento (`bankMovementId`, único). En borrador, el
movimiento se ve "Reservado por OP-0012 (borrador)"; si se borra el borrador, se libera.

**Al confirmar:** para la forma de pago vinculada **no se crea movimiento nuevo ni cambia el saldo**: se
re-verifica dentro de la transacción que el movimiento siga libre y con el mismo importe y cuenta, se le
asigna la OP/recibo y queda conciliado. El asiento de la OP/recibo se genera como hoy (es el único asiento
de ese dinero). Si el movimiento cambió: no se confirma y se pide recargar.

**Anular un recibo** que usó un movimiento existente: el movimiento **se libera** (vuelve a "falta recibo")
en vez de crear un contramovimiento, porque el dinero sí entró al banco. El asiento se revierte como hoy.
Lo mismo para depósitos vinculados a mano con "Vincular documento" (hoy se crea un contramovimiento: es un
error que se corrige). Solo se crea contramovimiento por los depósitos que creó el propio recibo.
(Las OP no tienen anulación hoy.)

**Transferencias que no cierran con facturas** (anticipos, pagos de más): fuera de alcance. Para no dejarlas
colgadas, un movimiento libre sin asiento propio tiene la acción **"Asignar cuenta contable"**: se elige la
cuenta (p. ej. "Anticipos a proveedores") y se genera su asiento, como en el movimiento manual. Desde ese
momento tiene asiento propio.

**"Vincular documento"** (OP/recibo confirmado sin formas de pago + movimiento existente) queda como está.

### 4. Ofrecer un movimiento existente al confirmar (B2)

Al confirmar una OP o un recibo creado de la forma habitual, por cada forma de pago que mueve fondos de una
cuenta bancaria se buscan movimientos **libres** (mismas condiciones que en B1) de esa cuenta, mismo
importe, mismo sentido, ±5 días de la fecha del documento. Si hay alguno, antes de confirmar se muestra:

```
Ya hay un movimiento que coincide con la transferencia de $ 285.862,50:
  ( ) 03/11 TRANSF RECIBIDA GRUAS MEYRO   — resumen nov.
  ( ) 05/11 TRANSFERENCIA                 — importado de Excel
  ( ) Crear un movimiento nuevo
                                   [Cancelar] [Confirmar]
```

Sin coincidencias, se confirma como hoy, sin diálogo. La elección se re-verifica en el servidor.

### 5. Asiento propio de un movimiento (decidido: se revierte)

Hoy el movimiento manual con cuenta contable genera un asiento pero **no guarda la relación**. Se agrega
`BankMovement.journalEntryId` y se completa desde ahora (manual, resumen y "Asignar cuenta contable").

- **Movimientos anteriores:** la migración enlaza cada movimiento con su asiento buscando el texto que arma
  `createJournalEntryForBankMovement` (`Mov. bancario - {descripción} ({banco} - {número})`) más empresa,
  fecha e importe. Solo se enlaza cuando hay **un único** asiento candidato sin usar; los ambiguos quedan sin
  enlazar y se informan en el log de la migración. *(Mi decisión.)*
- **Al confirmar** una OP/recibo que usa un movimiento con asiento propio, dentro de la misma transacción:
  - asiento **contabilizado**: se crea el asiento de reversión **con la fecha del movimiento** (no la de
    hoy), usando los campos de reversión existentes (`originalEntryId`, `reversalEntryId`, `reversedBy`,
    `reversedAt`), y se quita el enlace del movimiento;
  - asiento en **borrador**: se elimina, igual que hace hoy la reversión de documentos comerciales;
  - si el período de esa fecha está **cerrado**, no se confirma: "El asiento N° 123 del movimiento es de un
    período cerrado; no se puede revertir".
- **Antes de confirmar** (al generar desde el movimiento y en el diálogo de B2), la pantalla avisa: "Se va a
  revertir el asiento N° 123 del movimiento".
- El asiento de la OP/recibo se genera como hoy; termina siendo el único asiento de ese dinero.

### 6. Modelo de datos

- `BankStatement` (sección 5): empresa, cuenta, período, saldos leídos, clave del archivo, usuario, fecha.
- `BankMovement.statementId` (opcional), `BankMovement.journalEntryId` (opcional).
- `PaymentOrderPayment.bankMovementId` y `ReceiptPayment.bankMovementId`: opcionales, **únicos**.

### 7. Permisos

- Leer y aplicar resumen: `commercial.treasury.bank-accounts` `create` (y `update` para conciliar).
- Generar OP: permiso de crear OP; generar recibo: permiso de crear recibo; confirmar, el de siempre.
- Asignar cuenta contable: `commercial.treasury.bank-accounts` `update`.
- La importación de movimientos por Excel hoy no verifica permisos: se agrega `checkPermission` de crear.
  *(Mi decisión: lo tocamos de paso.)*

### 7b. Moneda

Generar OP/recibo desde un movimiento, B2 y "Asignar cuenta contable" solo en cuentas en pesos (las OP no
tienen moneda). La lectura y aplicación del resumen funciona en cualquier moneda, en la de la cuenta.
*(Mi decisión.)*
- La empresa sale siempre de la sesión.

### 8. Pruebas y documentación

- Vitest: unión de hojas y control de saldos (con y sin saldo parcial); destino sugerido; reglas de
  "movimiento libre"; confirmar OP/recibo con movimiento vinculado (sin movimiento nuevo, sin cambio de
  saldo, re-verificación); B2 (candidatos, elección, re-verificación); anular recibo que usó movimiento o
  depósito vinculado a mano; reversión del asiento propio (contabilizado, borrador, período cerrado);
  enlace de asientos viejos (único, ambiguo, sin candidato); asignar cuenta contable.
- Navegador con el servidor de IA simulado: resumen de 4 hojas, reintento de una hoja, aplicar, generar OP
  y recibo desde movimientos, B2.
- Guía de usuario (tesorería), `docs/modules/`, `data-model.md`.

## Queda a criterio de quien construye

- Prompt y esquema de la hoja, esfuerzo, tiempos por hoja.
- Componentes y cómo se pasa el movimiento al formulario de OP/recibo.
- Textos de la interfaz.

## Respondido al revisar el diseño

- Movimiento con asiento propio → se revierte (usuario).
- Anticipos → fuera de alcance; "Asignar cuenta contable" para no dejarlos colgados (usuario + mi decisión).
- Asientos de movimientos viejos → enlace por texto, fecha e importe en la migración (mi decisión).
- "Vincular documento" se mantiene; anular recibo libera depósitos vinculados a mano (mi decisión).
- Solo pesos para OP/recibo desde movimientos (mi decisión).
