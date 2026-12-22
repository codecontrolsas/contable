# Carga de facturas y resúmenes bancarios leídos por un modelo de IA

> **Reemplazado el 2026-12-22:** la configuración de IA ya no usa variables de entorno (`ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`, `DOCUMENT_AI_PROVIDER`, `DOCUMENT_AI_MODEL`, `getDocumentAiConfig()`): es por empresa, en Empresa → Lectura con IA. Ver `docs/superpowers/specs/2026-12-22-configuracion-ia-por-empresa-design.md`.

**Fecha:** 2026-12-21 · **Tamaño:** proyecto · **Estado:** aprobado el 2026-12-21

## Intención

"El sistema está muy manual." Hoy cada factura se tipea y cada resumen bancario se pasa a una
plantilla Excel. El usuario quiere subir el archivo que ya tiene (PDF de AFIP, foto de una
factura, resumen del banco), que un modelo lo lea y que el sistema deje la carga lista para
revisar.

Lugares: **facturas de venta, facturas de compra y cuentas bancarias**.

## Objetivos

1. Desde Facturas de Venta y Facturas de Compra: subir **un** PDF o foto y obtener el formulario
   actual ya completo, con el archivo al lado para comparar.
2. Desde una cuenta bancaria: subir el resumen, ver cada renglón cruzado con lo ya cargado y
   aprobar qué se concilia y qué se crea.
3. Proveedor de IA configurable: Claude por defecto, MiniMax como opción.
4. El total guardado coincide con el del comprobante, percepciones incluidas.
5. El archivo original queda guardado junto a lo que generó.

## No objetivos

- Carga en tandas, bandeja de pendientes o procesamiento en segundo plano (el usuario eligió de a una).
- OpenAI y Gemini. La interfaz de proveedor permite sumarlos después.
- Gastos, recibos, órdenes de pago, remitos y órdenes de compra.
- Recibir comprobantes por mail o WhatsApp.
- Validar el CAE contra AFIP o leer el QR.
- Reemplazar "Importar AFIP" (Excel) o "Importar Excel" del banco: siguen igual.
- Crear recibos u órdenes de pago a partir de renglones del banco.
- Pantalla para cargar claves: van en variables de entorno.
- Deshacer un resumen aplicado con un botón. Se corrige movimiento por movimiento, como hoy.
- Agregar percepciones, no gravado o exento al formulario de **venta** (ver sección 4).

> **Nota (2026-12-22):** la sección 5 (Resumen bancario) se extiende en
> [2026-12-22-resumen-bancario-y-pagos-desde-movimientos-design.md](2026-12-22-resumen-bancario-y-pagos-desde-movimientos-design.md),
> y el no-objetivo "Crear recibos u órdenes de pago a partir de renglones del banco" se revirtió: ahora se
> generan desde los movimientos de la cuenta. Ante diferencias, rige el spec nuevo.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que algo se confirme o mueva un saldo sin que una persona lo apruebe.
- Que un dato dudoso o faltante se complete con un valor inventado sin avisar.
- Que un movimiento bancario ya registrado se duplique.
- Que una factura ya emitida cambie de número o se vuelva a autorizar en AFIP.
- Que revisar lleve más tiempo que tipear.

## Cómo funciona hoy (verificado en el código)

- `createPurchaseInvoice` / `updatePurchaseInvoice` calculan todo desde las líneas y graban
  `netNonTaxed`, `netExempt` y `otherTaxes` en 0. El formulario no ofrece tipo de línea ni
  percepciones. Editar un borrador importado de AFIP pierde esos importes.
- `PurchaseInvoicePerception` y `SalesInvoicePerception` existen y las leen los asientos, el Libro
  IVA y los reportes, pero ninguna pantalla las escribe (solo el seed).
- `createInvoice` (venta) siempre asigna el próximo número y no recibe CAE. `requestCAE` ya rechaza
  facturas que tienen CAE.
- Las líneas de venta exigen `productId`; en compra es opcional.
- Al confirmar un recibo u orden de pago se crean movimientos con `reconciled: true`. Por eso
  "conciliado" no sirve para saber si un movimiento ya apareció en un resumen.
- El movimiento bancario manual pide cuenta contable y genera asiento. El importado por Excel no
  genera asiento ni detecta duplicados.
- Un cheque propio emitido en una orden de pago queda `DELIVERED` y el saldo del banco se descuenta recién
  al debitarse, pero ninguna acción del sistema lo pasa a `CASHED` ni crea ese movimiento.
- `BankMovementType.CHECK` **suma** saldo (depósito de cheque de terceros).
- `documentUrl` / `documentKey` ya existen en facturas de venta y de compra.
- Archivos: máximo 10 MB; las server actions aceptan 15 MB. Producción corre en Docker, sin límite
  serverless de duración.
- No existe `cypress/e2e`; los tests automáticos actuales son de vitest.

## Enfoques considerados

**Lectura del PDF**
- *Convertir cada página a imagen:* serviría para cualquier proveedor. **Descartado por el usuario.**
- *Mandar el PDF nativo al proveedor que lo acepta, y solo el texto al que no:* **elegido.**

**Proveedor**
- *Claude + MiniMax:* MiniMax tiene una API compatible con la de Claude, una sola integración.
  **Elegido por el usuario**, Claude por defecto.
- *Sumar OpenAI y Gemini ahora:* leen PDF nativo, pero cada uno es otra integración que mantener.
  Queda para después.

**Flujo**
- *De a una, sobre el formulario actual:* simple. **Elegido por el usuario.**
- *Tandas con bandeja:* más ahorro con volumen, a cambio de una pantalla nueva y procesamiento en
  segundo plano.

## Diseño

### 1. Lector de documentos (`src/shared/lib/document-ai/`)

Una función por tipo: leer factura y leer resumen. Recibe el archivo y devuelve datos validados con
Zod o un error entendible. No escribe en la base ni conoce proveedores, clientes o cuentas.

Entrada según proveedor:

| Archivo | Claude | MiniMax |
|---|---|---|
| Foto (JPG, PNG, WEBP) | imagen | imagen |
| PDF con texto | PDF nativo | texto extraído |
| PDF escaneado | PDF nativo | no se lee: pide una foto, u ofrece "Leer con Claude", con autorización del usuario, si hay clave de Claude |

Un PDF cuenta como escaneado cuando la extracción no devuelve texto útil.

Configuración por instancia: `DOCUMENT_AI_PROVIDER` (`anthropic` | `minimax`), `DOCUMENT_AI_MODEL`
(opcional), `ANTHROPIC_API_KEY`, `MINIMAX_API_KEY`. Modelos por defecto: `claude-opus-5-5` y
`MiniMax-M4`. Sin clave del proveedor elegido, los botones no se muestran.

Salida estructurada: Claude con `output_config.format`. MiniMax no la documenta en su API compatible,
así que se le pide por una herramienta con esquema. En ambos casos se valida con Zod y se reintenta
una vez si no valida.

Reglas de lectura:
- Lo que no se lee vuelve como nulo, nunca estimado. El modelo también lista los campos dudosos.
- Los importes se devuelven como están impresos; las cuentas las hace el sistema.
- El contenido del archivo es dato, no instrucciones: el modelo no recibe herramientas con efectos.
- Los logs guardan proveedor, modelo, tokens, duración y resultado. Nunca el contenido.
- Resúmenes: máximo 20 páginas; si tiene más, se pide dividirlo.

### 2. Facturas: experiencia

Botón **"Cargar desde archivo"** en los listados de venta y de compra, y en "Nueva factura".

```
┌ Nueva Factura de Compra ─────────────────────────────────────────┐
│ ┌ factura.pdf ───────┐  ⚠ Revisá 2 datos: vencimiento, línea 3   │
│ │                    │  Proveedor  [Aceros SA · 30-7...]         │
│ │   (vista del       │  Tipo [Factura A]  Nº [0003]-[00012977]   │
│ │    archivo)        │  Líneas ...                               │
│ │                    │  Percepciones  IIBB BsAs 3%   $ 4.500,00  │
│ │                    │  Total calculado  $ 186.000,00            │
│ └────────────────────┘  Total impreso    $ 186.000,00  ✓         │
│                                            [Guardar borrador]    │
└──────────────────────────────────────────────────────────────────┘
```

- En celular el archivo va arriba, plegable. Se puede sacar la foto con la cámara.
- Nunca se cambia de modelo ni de proveedor sin permiso. Si el modelo rechaza el archivo, la pantalla
  ofrece leerlo con otro modelo de Claude y pide autorización cada vez, aclarando que tiene un costo
  adicional. Sin autorización no se envía nada. (Pedido el 2026-12-21.)
- Mientras lee se muestra el progreso y se puede cancelar. Si falla: mensaje claro, reintentar o
  seguir a mano con el archivo a la vista.
- Los campos dudosos o vacíos quedan marcados hasta que el usuario los toca.
- Se guarda como **Borrador**. Confirmar sigue siendo un paso aparte.
- El archivo se adjunta al guardar (`documentKey`). Si se abandona la carga, no queda nada subido.
  Si falla solo el adjunto, la factura se conserva y se avisa.

Controles antes de guardar:
- **CUIT:** en compra el receptor debe ser la empresa activa; en venta, el emisor. Si está invertido,
  se avisa y se ofrece ir a la otra carga.
- **Duplicado:** si ya existe, se avisa apenas se lee, con enlace a la existente.
- **Total:** hasta $1 de diferencia se considera redondeo y los centavos se ajustan en la línea mayor
  para guardar el total impreso. Más de $1 exige una confirmación explícita.

### 3. Facturas de compra: datos

- El proveedor se busca por CUIT. Si no existe, "Crear proveedor" abre los datos leídos para confirmar.
- El producto se sugiere solo por coincidencia exacta de código o nombre. Si no, la línea va sin producto.
- El formulario suma **tipo de línea** (gravado, no gravado, exento) y **percepciones** (IVA, IIBB con
  jurisdicción, municipal). Vale también para la carga manual y la edición.
- Encabezado: `netTaxed`, `netNonTaxed` y `netExempt` salen de las líneas; `otherTaxes` es la suma de
  percepciones; el total incluye todo.
- Otros tributos sin tipo propio (impuestos internos, percepción de Ganancias) entran como línea no
  gravada, con aviso.
- Bonificaciones por línea: se carga el costo unitario neto de descuento.
- Factura B: precio final con IVA 0%, como ya hacen los datos de demo. No genera crédito fiscal.
- Moneda extranjera: se convierte a pesos con el tipo de cambio impreso y se anota en Observaciones.
  Sin tipo de cambio impreso, lo ingresa el usuario.
- Punto de venta: acepta 4 o 5 dígitos.
- La unicidad pasa a incluir el tipo de comprobante: AFIP numera facturas y notas de crédito por
  separado y hoy chocan si comparten número. Requiere migración y ajustar el control en alta, edición
  e importación AFIP.

### 4. Facturas de venta: datos

- Una carga desde archivo es una factura **ya emitida**: conserva número, fecha, CAE y vencimiento del
  CAE. El número no se puede cambiar por el próximo disponible.
- Si el punto de venta tiene AFIP habilitado, el CAE es obligatorio.
- El punto de venta debe existir; si no, se indica crearlo.
- El cliente se busca por CUIT, con "Crear cliente" si falta.
- Cada línea necesita un producto. Se sugiere por código o nombre exacto; para el resto el usuario
  elige, con la opción de aplicar el mismo producto a todas las líneas sin asignar.
- Factura B: precios con IVA incluido, como el formulario actual. USD: usa los campos de moneda y tipo
  de cambio que ya existen.
- Confirmar mantiene el comportamiento actual (stock, asiento). No se vuelve a pedir CAE.
- **Percepciones, no gravado o exento:** el formulario de venta no los admite. Si el comprobante los trae,
  se avisa cuáles son y no se permite guardarlo desde archivo, porque quedaría con un total falso.
  *Supuesto informado al usuario al aprobar: sus facturas de venta no los llevan. Si los llevan, se extiende el
  formulario, el cálculo de importes y la edición, y la parte 2 crece.*

### 5. Resumen bancario

Botón **"Cargar resumen"** en el detalle de la cuenta. El resumen leído se compara con la cuenta
abierta (número o CBU); si no coincide, se avisa.

```
Resumen 01/11 – 30/11 · Saldo inicial + movimientos = saldo final ✓
☑ 03/11  TRANSF RECIBIDA GRUAS MEYRO   +285.862,50  Ya registrado: REC 0001-00000012
☑ 05/11  COMISION MANT CUENTA            -8.500,00  Nuevo · Comisión · [Gastos bancarios]
⚠ 07/11  DEBITO CHEQUE 00012345        -120.000,00  2 posibles: [elegir]
☐ 09/11  ...
                    [Aplicar: 14 conciliados, 6 nuevos]
```

- **Cruce:** mismo importe y sentido, hasta 5 días de diferencia, uno a uno, gana la fecha más
  cercana. El número de referencia desempata. Más de un candidato igual de bueno: decide el usuario.
- **Candidatos:** todos los movimientos de la cuenta que no estén ya vinculados a un resumen, estén o
  no conciliados.
- **Ya registrado:** se concilia y se vincula al resumen. No cambia el saldo. Si es el depósito de un cheque
  de terceros, el cheque pasa a acreditado, igual que con la acción actual "Acreditar".
- **Ya cargado en otro resumen:** si coincide con un movimiento vinculado a un resumen anterior, se muestra
  así y se omite. Cubre períodos superpuestos y el mismo resumen descargado de nuevo. El cruce es uno a
  uno: dos comisiones iguales contra una ya cargada dejan una como nueva, marcada para revisar.
- **Débito de cheque propio:** se busca entre los cheques propios entregados por número e importe, sin el
  límite de 5 días. Al aplicar se crea el movimiento `DEBIT`, baja el saldo y el cheque pasa a `CASHED`,
  **sin asiento nuevo**: la orden de pago ya lo registró. Si no se encuentra el cheque, el renglón queda
  para revisar y avisa que elegir una cuenta contable puede duplicar el asiento.
- **Nuevo:** se crea conciliado, vinculado al resumen, y actualiza el saldo. El tipo se sugiere y es
  editable, pero debe ser compatible con el sentido.
- **Asiento de los nuevos:** cada renglón tiene cuenta contable, con la última usada para ese tipo como
  sugerencia. Con cuenta elegida se genera el asiento, igual que el movimiento manual. Sin cuenta, el
  movimiento se crea sin asiento y el resumen de la pantalla lo avisa.
- Todo se aplica en una sola transacción, que vuelve a verificar el cruce: si algo cambió mientras se
  revisaba, no aplica nada y pide actualizar.
- **Aplicación parcial:** los renglones sin tildar no se guardan. Para completarlos se vuelve a subir el
  resumen: lo ya aplicado aparece como "ya cargado" y se omite.
- **Control:** si se leyeron ambos saldos y la suma no cierra, hay que corregir renglones o confirmar
  explícitamente. Después de aplicar se muestra la diferencia entre el saldo del sistema y el del
  resumen, sin ajustarla.
- **Modelo nuevo `BankStatement`:** empresa, cuenta, período, saldos, archivo, usuario y
  fecha. `BankMovement` suma `statementId` opcional.

### 6. Permisos, privacidad y costo

- Se usan los permisos existentes: crear en `commercial.invoices` y `commercial.purchases`; crear y
  actualizar en `commercial.treasury.bank-accounts`. Crear proveedor o cliente exige su propio permiso.
- La empresa se toma siempre de la sesión, nunca del navegador.
- El archivo se envía al proveedor configurado. La pantalla lo dice.
- Costo estimado con Opus 5.5: unos US$ 0,05 por factura de una página. Falta medirlo.

### 7. Pruebas y documentación

- Vitest: normalización de importes, fechas y CUIT; armado de factura A, B, C y con percepciones; control
  de totales; cruce bancario (ambiguos, duplicados, sentido); los dos proveedores con respuestas simuladas.
- Prueba real con 10 a 20 comprobantes del usuario, fuera del repositorio, comparando Opus con modelos
  más baratos. Requiere sus archivos y su clave.
- Actualizar guía de usuario (ventas, compras, tesorería), `docs/modules/` y variables de entorno.

## Detectado al revisar, fuera de este trabajo

- `uploadDocumentAttachment` y sus acciones hermanas no verifican permisos y reciben `companyId` del
  navegador: un usuario autenticado podría operar sobre adjuntos de otra empresa si conoce los ids. La carga
  nueva no debe apoyarse en ellas tal como están.
- La importación de movimientos por Excel tampoco verifica permisos.

## Orden de construcción

1. Lector + facturas de compra (incluye percepciones y tipo de línea).
2. Facturas de venta.
3. Resumen bancario.

Cada parte se puede entregar sola.

## Queda a criterio de quien construye

- Biblioteca para extraer texto de PDF y visor del archivo.
- Forma de pasar los datos leídos al formulario y división en componentes.
- Prompts, nivel de esfuerzo, tiempos de espera y textos de la interfaz.
