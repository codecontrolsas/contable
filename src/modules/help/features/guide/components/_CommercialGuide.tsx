'use client';

import {
  ArrowLeftRight,
  Banknote,
  ClipboardList,
  Contact,
  FileSpreadsheet,
  FileText,
  Info,
  Package,
  PackageCheck,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tags,
  UserSearch,
  Users,
  Warehouse,
} from 'lucide-react';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Badge } from '@/shared/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { Separator } from '@/shared/components/ui/separator';
import { _PurchaseInvoiceFromFileGuide } from './_PurchaseInvoiceFromFileGuide';
import { _SalesInvoiceFromFileGuide } from './_SalesInvoiceFromFileGuide';
import { _QuotesGuideSection } from './_QuotesGuideSection';
import { _ArcaGuide } from './_ArcaGuide';
import { _CrmFollowupGuide } from './_CrmFollowupGuide';
import { _CrmOpportunitiesGuide } from './_CrmOpportunitiesGuide';
import { _CrmReportsGuide } from './_CrmReportsGuide';

export function _CommercialGuide() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold">Comercial</h2>
        <p className="text-muted-foreground">CRM, productos, facturación de ventas y compras</p>
      </div>

      {/* Clientes y Proveedores */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Clientes y Proveedores
          </CardTitle>
          <CardDescription>Gestión de tu cartera comercial</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            <strong>Clientes</strong> y <strong>Proveedores</strong> comparten una estructura
            similar:
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Ventas → Clientes</strong> o <strong>Compras → Proveedores</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo</strong>
            </li>
            <li>
              Completa los datos:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Razón social / nombre (obligatorio)</li>
                <li>CUIT</li>
                <li>Condición ante IVA</li>
                <li>Email, teléfono, sitio web, dirección</li>
                <li>Plazo de pago (días)</li>
                <li>Límite de crédito</li>
                <li>Lista de precios (clientes)</li>
              </ul>
            </li>
          </ol>
          <p className="mt-2">
            El <strong>detalle</strong> del cliente incluye pestañas:
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>General</strong>: datos de contacto y persona de contacto
            </li>
            <li>
              <strong>Remitos</strong>: remitos de entrega emitidos al cliente
            </li>
            <li>
              <strong>Cuenta Corriente</strong>: facturas, cobros/pagos, saldo
            </li>
            <li>
              <strong>Cotizaciones</strong>: los presupuestos del cliente con su estado, moneda y
              total. Desde el ícono del clip abrís el último PDF enviado, y con{' '}
              <strong>Nuevo presupuesto</strong> creás uno con el cliente ya elegido
            </li>
            <li>
              <strong>Documentos</strong>: carpeta para guardar papeles del cliente, como la
              constancia de inscripción. Acepta PDF, JPG o PNG de hasta 10 MB
            </li>
          </ul>
        </CardContent>
      </Card>

      {/* Presupuestos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Presupuestos (Cotizaciones)
          </CardTitle>
          <CardDescription>Propuestas enviadas a clientes y su PDF</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            En <strong>Comercial → Cotizaciones</strong> cargás los ítems, precios y la moneda de la
            cotización. Los estados son <strong>Borrador</strong>, <strong>Enviado</strong>,{' '}
            <strong>Aceptado</strong>, <strong>Rechazado</strong>, <strong>Expirado</strong> y{' '}
            <strong>Completado</strong> (cuando ya se facturó todo).
          </p>
          <p>
            <strong>Adjuntar el PDF enviado:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>Abrí el presupuesto</li>
            <li>
              En <strong>Documentos adjuntos</strong> hacé clic en <strong>Subir archivo</strong> o
              arrastrá el PDF
            </li>
            <li>
              Podés subir varias versiones; la más nueva queda primera. Solo se aceptan PDF de hasta
              10 MB
            </li>
          </ol>
          <p className="text-sm text-muted-foreground">
            El PDF también se ve desde la ficha del cliente, pestaña <strong>Cotizaciones</strong>.
            Si eliminás un presupuesto en borrador, se eliminan también sus archivos.
          </p>
        </CardContent>
      </Card>

      {/* Productos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Productos
          </CardTitle>
          <CardDescription>Catálogo de productos y servicios</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Almacenes → Productos</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Producto</strong>
            </li>
            <li>
              Completa:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Código (único)</li>
                <li>Nombre y descripción</li>
                <li>Categoría (estructura de árbol)</li>
                <li>Unidad de medida</li>
                <li>Precio de venta (sin IVA y con IVA)</li>
                <li>Alícuota de IVA</li>
                <li>Código de barras (opcional)</li>
                <li>¿Controla stock?: activa seguimiento en almacenes</li>
              </ul>
            </li>
          </ol>
          <p className="text-sm text-muted-foreground">
            Si activas el control de stock, el producto se gestiona desde <strong>Almacenes</strong>
            .
          </p>

          <p className="mt-3">
            <strong>Categorías de Productos:</strong>
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              Desde <strong>Configuración → Almacenes → Categorías</strong> puedes organizar los productos en una
              estructura de árbol jerárquico
            </li>
            <li>
              Cada categoría puede tener <strong>subcategorías</strong> (categoría padre/hijo)
            </li>
            <li>Al crear o editar un producto, selecciona la categoría correspondiente</li>
          </ul>
        </CardContent>
      </Card>

      {/* Listas de Precios */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tags className="h-5 w-5" />
            Listas de Precios
          </CardTitle>
          <CardDescription>Precios diferenciados para tus clientes</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Las listas de precios permiten definir precios especiales por producto, que se aplican
            automáticamente al facturar según el cliente.
          </p>
          <p>
            <strong>Crear una lista de precios:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Almacenes → Listas de Precios</strong>
            </li>
            <li>
              Haz clic en <strong>Nueva Lista</strong>
            </li>
            <li>
              Ingresa el <strong>nombre</strong> y opcionalmente una <strong>descripción</strong>
            </li>
            <li>
              Marca como <strong>lista por defecto</strong> si corresponde
            </li>
            <li>
              En el <strong>detalle</strong> de la lista, agrega productos con su precio especial
            </li>
          </ol>

          <p className="mt-3">Cada ítem de la lista tiene:</p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Producto</strong>: selecciona del catálogo
            </li>
            <li>
              <strong>Precio sin IVA</strong>: el precio especial para esta lista
            </li>
            <li>
              <strong>Precio con IVA</strong>: se calcula automáticamente según la alícuota del
              producto
            </li>
          </ul>

          <p className="text-sm text-muted-foreground mt-3">
            Al asignar una lista de precios a un cliente, las facturas de venta usarán
            automáticamente los precios de esa lista.
          </p>
        </CardContent>
      </Card>

      {/* Presupuestos */}
      <_QuotesGuideSection />

      {/* Facturas de Venta */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5" />
            Facturas de Venta
          </CardTitle>
          <CardDescription>Emisión y gestión de comprobantes de venta</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            <strong>Crear una factura:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Ventas → Facturas de Venta</strong> y haz clic en{' '}
              <strong>Nueva Factura</strong>
            </li>
            <li>
              Selecciona el <strong>cliente</strong>
            </li>
            <li>
              Selecciona el <strong>punto de venta</strong> y <strong>tipo de comprobante</strong>:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Factura A, B o C</li>
                <li>Nota de Crédito A, B o C</li>
                <li>Nota de Débito A, B o C</li>
              </ul>
            </li>
            <li>
              Indica la <strong>fecha de emisión</strong> y opcionalmente el{' '}
              <strong>vencimiento</strong>
            </li>
            <li>
              Agrega <strong>líneas de productos</strong>: producto, cantidad, precio unitario,
              alícuota IVA
            </li>
            <li>El sistema calcula automáticamente subtotal, IVA y total</li>
            <li>
              Haz clic en <strong>Guardar</strong> (queda en Borrador)
            </li>
          </ol>

          <p className="mt-3">
            <strong>Estados de la factura:</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">Borrador</Badge>
            <span>→</span>
            <Badge>Confirmada</Badge>
            <span>→</span>
            <Badge variant="outline">Cobrada / Parcial</Badge>
          </div>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground mt-2">
            <li>
              <strong>Borrador</strong>: se puede editar y modificar
            </li>
            <li>
              <strong>Confirmada</strong>: ya no se puede editar, genera asiento contable automático
            </li>
            <li>
              <strong>Cobrada / Parcialmente cobrada</strong>: según los recibos aplicados
            </li>
            <li>
              Se puede <strong>anular</strong> una factura confirmada: se devuelve el stock, se
              revierte el asiento contable y se liberan las notas de crédito aplicadas. Si tiene
              cobros, primero hay que anular los recibos
            </li>
          </ul>

          <p className="mt-3 text-sm text-muted-foreground">
            Para notas de crédito/débito, al seleccionar el tipo se habilita el campo{' '}
            <strong>Factura original</strong> que vincula ambos comprobantes.
          </p>

          <p className="mt-3 text-sm text-muted-foreground">
            <strong>Factura B (Régimen de Transparencia Fiscal - Ley 27.743):</strong> en las
            facturas tipo B el <strong>precio que cargás ya incluye el IVA</strong> (es el precio
            final que paga el consumidor), por lo que el{' '}
            <strong>total del ítem es igual al precio unitario</strong>. El sistema extrae y muestra
            por separado el <strong>IVA Contenido</strong> (ese IVA se computa para tu posición de
            IVA pero no se le suma al cliente), tanto en el detalle como en el PDF. En cambio, en
            Factura A el precio se carga sin IVA y el sistema lo agrega.
          </p>

          <p className="mt-3 text-sm text-muted-foreground">
            <strong>Facturar en dólares:</strong> si cotizaste en dólares, en el formulario elegí{' '}
            <strong>Moneda de los precios → Dólares</strong> y cargá los precios en USD. El{' '}
            <strong>tipo de cambio de emisión</strong> se completa con el dólar vendedor cargado en{' '}
            <strong>Contabilidad → Tipos de cambio</strong> para la fecha de la factura (podés
            cambiarlo). La factura se emite y se informa a ARCA <strong>en pesos</strong> (precio en
            USD × tipo de cambio), y el detalle y el PDF muestran la leyenda{' '}
            <strong>&quot;Equivalente a USD … — TC …&quot;</strong>. Al facturar un presupuesto en
            dólares, la factura toma esa moneda; si es Factura B, los precios del presupuesto (sin
            IVA) pasan solos a precio con IVA.
          </p>

          <p className="mt-3 text-sm text-muted-foreground">
            <strong>Pendiente de presupuestos aceptados:</strong> al elegir el cliente, si tiene
            presupuestos aceptados con ítems sin facturar, aparece un panel con cada ítem
            (&quot;Pendiente 8 de 12&quot; o &quot;A consumo&quot;). Con <strong>Agregar</strong> se
            suma a la factura con el precio del presupuesto; en los ítems a consumo cargás la
            cantidad consumida. Podés combinar ítems de varios presupuestos de la misma moneda. Lo
            facturado se descuenta del presupuesto recién al <strong>confirmar</strong> la factura.
          </p>

          <p className="mt-3 text-sm text-muted-foreground">
            <strong>Listado de facturas:</strong> la tabla muestra para cada comprobante el{' '}
            <strong>Neto</strong> (base imponible), el <strong>IVA</strong> y el{' '}
            <strong>Total</strong>. Podés ordenar por cualquiera de esas columnas.
          </p>
        </CardContent>
      </Card>

      <_SalesInvoiceFromFileGuide />

      <_ArcaGuide />

      {/* Facturas de Compra */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5" />
            Facturas de Compra
          </CardTitle>
          <CardDescription>Registro de comprobantes de proveedores</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>Las facturas de compra funcionan de manera similar a las de venta:</p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              Se vinculan a un <strong>proveedor</strong>
            </li>
            <li>Mismos tipos de comprobante (A, B, C, NC, ND)</li>
            <li>Mismo flujo: Borrador → Confirmada → Pagada</li>
            <li>
              Se puede indicar el <strong>número de comprobante</strong> del proveedor
            </li>
            <li>Al confirmar, genera asiento contable automático</li>
            <li>
              El listado muestra las columnas <strong>Neto</strong>, <strong>IVA</strong> y{' '}
              <strong>Total</strong> de cada comprobante
            </li>
          </ul>
          <p>
            <strong>Cargar una factura a mano:</strong>
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              Cada línea tiene un <strong>Tipo</strong>: <strong>Gravado</strong> (lleva IVA según
              la alícuota que elijas), <strong>Exento</strong> o <strong>No gravado</strong> (sin
              IVA: la alícuota queda en 0). Del tipo depende cómo se calcula el IVA.
            </li>
            <li>
              En la sección <strong>Percepciones</strong> tocá <strong>Agregar percepción</strong>{' '}
              por cada percepción que traiga la factura: elegí el tipo (<strong>IVA</strong>,{' '}
              <strong>IIBB</strong> o <strong>Municipal</strong>), la jurisdicción (la provincia en
              IIBB, el municipio en las municipales), la alícuota y la base imponible. El importe
              se calcula solo y lo podés corregir si en la factura figura otro.
            </li>
            <li>
              Al editar una factura que ya tenía tributos sin detallar (por ejemplo, importada de
              AFIP), aparece el campo <strong>Otros tributos</strong> con ese importe. Si
              detallás esos tributos como percepciones, bajá el importe de Otros tributos para no
              contarlos dos veces.
            </li>
            <li>
              Abajo se muestran el subtotal, el IVA, las percepciones, los otros tributos y el{' '}
              <strong>Total</strong>. El <strong>Total impreso</strong> para comparar con el
              calculado aparece solo cuando la factura se carga desde un archivo (mirá la sección
              siguiente).
            </li>
          </ul>
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <strong>Al confirmar puede aparecer</strong> «Configurá la cuenta de percepciones de
            IVA sufridas antes de confirmar esta factura» (o de IIBB). Significa que la
            contabilidad todavía no tiene la cuenta donde se registran esas percepciones, y por
            eso la factura no se confirma. Elegila en{' '}
            <strong>Contabilidad → Configuración</strong>, sección Integración Comercial →{' '}
            <strong>Percepciones</strong> (Perc. IVA Sufrida y Perc. IIBB Sufrida), y volvé a
            confirmar. Las percepciones municipales no necesitan una cuenta propia: se
            suman a Compras.
          </p>
          <p className="text-sm text-muted-foreground mt-2">
            Los pagos se registran desde <strong>Tesorería → Órdenes de Pago</strong>.
          </p>
          <p className="text-sm text-muted-foreground">
            También podés cargar la factura subiendo el PDF o una foto: mirá la sección
            siguiente.
          </p>
        </CardContent>
      </Card>

      <_PurchaseInvoiceFromFileGuide />

      {/* Cuenta Corriente */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5" />
            Cuenta Corriente
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>La cuenta corriente muestra el resumen financiero de un cliente o proveedor:</p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Total facturado</strong>: suma de todas las facturas confirmadas
            </li>
            <li>
              <strong>Total cobrado/pagado</strong>: suma de recibos/órdenes de pago
            </li>
            <li>
              <strong>Saldo</strong>: diferencia (lo que se debe o nos deben)
            </li>
            <li>Detalle de cada factura con su estado de cobro/pago</li>
            <li>Links directos a recibos y notas de crédito aplicadas</li>
          </ul>
        </CardContent>
      </Card>

      {/* Reportes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Reportes de Ventas y Compras
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>Desde la sección de reportes puedes:</p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Reporte de Ventas</strong>: facturas emitidas por período, con totales y
              filtros
            </li>
            <li>
              <strong>Reporte de Compras</strong>: facturas de compra por período
            </li>
            <li>
              <strong>Ventas por Cliente</strong> y <strong>Compras por Proveedor</strong>: un
              gráfico de torta y la columna «Participación» muestran cuánto pesa cada uno en el
              período elegido
            </li>
            <li>
              <strong>Informes Impositivos</strong>: Libro IVA Ventas, Libro IVA Compras y Posición
              Fiscal de IVA del período
            </li>
            <li>
              En todos los reportes las notas de crédito figuran en negativo y restan de los
              totales. Los borradores y las facturas anuladas no se incluyen
            </li>
            <li>Exportar ambos reportes a Excel</li>
          </ul>
        </CardContent>
      </Card>

      {/* Órdenes de Compra */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5" />
            Órdenes de Compra
          </CardTitle>
          <CardDescription>Solicitudes de compra a proveedores</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Las órdenes de compra (OC) permiten formalizar un pedido a un proveedor antes de recibir
            la mercadería o la factura.
          </p>
          <p>
            <strong>Crear una orden de compra:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Compras → Órdenes de Compra</strong>
            </li>
            <li>
              Haz clic en <strong>Nueva Orden de Compra</strong>
            </li>
            <li>
              Selecciona el <strong>proveedor</strong>
            </li>
            <li>
              Indica la <strong>fecha de emisión</strong> y opcionalmente la{' '}
              <strong>fecha de entrega esperada</strong>
            </li>
            <li>
              Agrega <strong>líneas de productos</strong>: descripción, cantidad, costo unitario,
              alícuota IVA
            </li>
            <li>
              Opcionalmente, configura <strong>cuotas de pago</strong> (semanal, quincenal o
              mensual)
            </li>
            <li>
              Agrega <strong>condiciones de pago</strong>, <strong>dirección de entrega</strong> y{' '}
              <strong>notas</strong> si corresponde
            </li>
            <li>
              Haz clic en <strong>Guardar</strong> (queda en Borrador)
            </li>
          </ol>

          <p className="mt-3">
            <strong>Estados:</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">Borrador</Badge>
            <span>→</span>
            <Badge variant="outline">Pendiente de Aprobación</Badge>
            <span>→</span>
            <Badge>Aprobada</Badge>
            <span>→</span>
            <Badge>Recibida Parcialmente</Badge>
            <span>→</span>
            <Badge>Completada</Badge>
          </div>
          <div className="flex flex-wrap gap-2 mt-1">
            <Badge variant="destructive">Cancelada</Badge>
          </div>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground mt-2">
            <li>
              <strong>Borrador</strong>: se puede editar libremente
            </li>
            <li>
              <strong>Pendiente de Aprobación</strong>: requiere aprobación para continuar
            </li>
            <li>
              <strong>Aprobada</strong>: lista para recibir mercadería
            </li>
            <li>
              <strong>Recibida Parcialmente</strong>: se generaron remitos parciales
            </li>
            <li>
              <strong>Completada</strong>: toda la mercadería fue recibida
            </li>
            <li>
              <strong>Cancelada</strong>: la OC fue anulada
            </li>
          </ul>

          <p className="text-sm text-muted-foreground mt-3">
            Desde el detalle de la OC puedes vincular facturas de compra y ver el estado de
            facturación (Sin facturar, Parcialmente facturada, Totalmente facturada).
          </p>
        </CardContent>
      </Card>

      {/* Remitos de Recepción */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PackageCheck className="h-5 w-5" />
            Remitos de Recepción
          </CardTitle>
          <CardDescription>Registro de mercadería recibida de proveedores</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los remitos registran la recepción física de productos en un almacén. Pueden crearse
            desde una orden de compra o de forma independiente.
          </p>
          <p>
            <strong>Crear un remito:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Compras → Remitos de Recepción</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Remito</strong>
            </li>
            <li>
              Selecciona el <strong>proveedor</strong>
            </li>
            <li>
              Selecciona el <strong>almacén</strong> donde se recibirá la mercadería
            </li>
            <li>
              Opcionalmente, vincula a una <strong>Orden de Compra</strong> o{' '}
              <strong>Factura de Compra</strong> (no ambas)
            </li>
            <li>
              Indica la <strong>fecha de recepción</strong>
            </li>
            <li>
              Agrega las <strong>líneas</strong>: producto, cantidad recibida, notas
            </li>
            <li>
              Haz clic en <strong>Guardar</strong> (queda en Borrador)
            </li>
          </ol>

          <p className="mt-3">
            <strong>Estados:</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">Borrador</Badge>
            <span>→</span>
            <Badge>Confirmado</Badge>
          </div>
          <div className="flex flex-wrap gap-2 mt-1">
            <Badge variant="destructive">Anulado</Badge>
          </div>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground mt-2">
            <li>
              <strong>Borrador</strong>: se puede editar
            </li>
            <li>
              <strong>Confirmado</strong>: se actualiza el stock del almacén automáticamente
            </li>
            <li>
              <strong>Anulado</strong>: se revierten los movimientos de stock
            </li>
          </ul>

          <p className="text-sm text-muted-foreground mt-3">
            Al confirmar un remito vinculado a una OC, se actualizan las cantidades recibidas en la
            orden y su estado puede pasar a Recibida Parcialmente o Completada.
          </p>
        </CardContent>
      </Card>

      {/* Remitos de Entrega */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Remitos de Entrega
          </CardTitle>
          <CardDescription>Registro de mercadería entregada a clientes</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los remitos de entrega registran la salida de productos de un almacén hacia un cliente.
            Al crear el remito, se descuenta el stock automáticamente.
          </p>
          <p>
            <strong>Crear un remito de entrega:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Ventas → Remitos de Entrega</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Remito</strong>
            </li>
            <li>
              Selecciona el <strong>cliente</strong>
            </li>
            <li>
              Selecciona el <strong>almacén</strong> de donde sale la mercadería
            </li>
            <li>
              Indica la <strong>fecha de entrega</strong>
            </li>
            <li>
              Agrega las <strong>líneas</strong>: busca el producto, indica cantidad y notas
            </li>
            <li>
              Haz clic en <strong>Crear Remito</strong> (se descuenta stock inmediatamente)
            </li>
          </ol>

          <p className="mt-3">
            <strong>Estados:</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">Pendiente de Entrega</Badge>
            <span>→</span>
            <Badge variant="success">Aceptado</Badge>
            <span>→</span>
            <Badge className="bg-blue-600">Facturado</Badge>
          </div>
          <div className="flex flex-wrap gap-2 mt-1">
            <Badge variant="destructive">Anulado</Badge>
          </div>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground mt-2">
            <li>
              <strong>Pendiente de Entrega</strong>: se puede editar (ej: si el cliente rechaza un
              producto). Al editar se recalcula el stock
            </li>
            <li>
              <strong>Aceptado</strong>: el cliente aceptó la mercadería. Listo para facturar
            </li>
            <li>
              <strong>Facturado</strong>: se generó una factura de venta desde este remito
            </li>
            <li>
              <strong>Anulado</strong>: se revierten los movimientos de stock
            </li>
          </ul>

          <p className="mt-3">
            <strong>Facturar remitos:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Desde la lista de remitos, haz clic en <strong>Facturar Remitos</strong>
            </li>
            <li>
              Selecciona un <strong>cliente</strong> (solo muestra clientes con remitos aceptados)
            </li>
            <li>
              Marca los <strong>remitos a facturar</strong> (pueden ser varios)
            </li>
            <li>
              Haz clic en <strong>Facturar</strong>: se crea una factura de venta en borrador con
              las líneas combinadas
            </li>
          </ol>
          <p className="mt-2 text-sm text-muted-foreground">
            Al confirmar esa factura no se vuelve a descontar el stock, porque ya salió con el
            remito. Si anulas la factura, los remitos vuelven a quedar aceptados.
          </p>

          <p className="text-sm text-muted-foreground mt-3">
            También puedes ver los remitos de un cliente desde su ficha en{' '}
            <strong>Clientes → [Cliente] → Remitos</strong>.
          </p>
        </CardContent>
      </Card>

      {/* Almacenes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Warehouse className="h-5 w-5" />
            Almacenes
          </CardTitle>
          <CardDescription>Gestión de depósitos y ubicaciones de stock</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            <strong>Crear un almacén:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Almacenes → Almacenes</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Almacén</strong>
            </li>
            <li>
              Completa:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Código (único)</li>
                <li>Nombre</li>
                <li>Tipo: Principal, Sucursal, En Tránsito o Virtual</li>
                <li>Dirección, ciudad, provincia (opcionales)</li>
              </ul>
            </li>
          </ol>

          <p className="mt-3">
            El <strong>detalle</strong> del almacén muestra:
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Stock</strong>: productos almacenados con cantidad total, reservada y
              disponible
            </li>
            <li>
              <strong>Movimientos</strong>: historial de entradas, salidas, transferencias y ajustes
            </li>
          </ul>

          <p className="text-sm text-muted-foreground mt-3">
            Solo los productos con la opción &quot;Controla stock&quot; activada aparecen en los
            almacenes.
          </p>
        </CardContent>
      </Card>

      {/* Stock y Movimientos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5" />
            Stock y Movimientos
          </CardTitle>
          <CardDescription>Control de inventario y trazabilidad de movimientos</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Desde <strong>Almacenes → Inventario</strong> puedes consultar el inventario global:
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Por Producto</strong>: stock total de un producto en todos los almacenes
            </li>
            <li>
              <strong>Por Almacén</strong>: stock de todos los productos en un almacén específico
            </li>
          </ul>

          <p className="mt-3">
            <strong>Tipos de movimiento de stock:</strong>
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Compra</strong>: entrada automática al confirmar remitos de recepción
            </li>
            <li>
              <strong>Venta</strong>: salida automática al confirmar facturas con control de stock
            </li>
            <li>
              <strong>Ajuste</strong>: corrección manual de cantidades (positivo o negativo)
            </li>
            <li>
              <strong>Transferencia Salida / Entrada</strong>: mover stock entre almacenes
            </li>
            <li>
              <strong>Devolución</strong>: productos devueltos
            </li>
            <li>
              <strong>Pérdida/Merma</strong>: registrar pérdidas de inventario
            </li>
          </ul>

          <p className="text-sm text-muted-foreground mt-3">
            Las <strong>transferencias</strong> y <strong>ajustes</strong> manuales se realizan
            desde <strong>Almacenes → Movimientos</strong> usando los botones
            correspondientes.
          </p>
        </CardContent>
      </Card>

      {/* Gastos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Banknote className="h-5 w-5" />
            Gastos
          </CardTitle>
          <CardDescription>Registro de gastos operativos del negocio</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los gastos permiten registrar erogaciones del negocio que no se vinculan a una factura
            de compra (alquileres, servicios, viáticos, etc.).
          </p>
          <p>
            <strong>Crear un gasto:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Compras → Gastos</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Gasto</strong>
            </li>
            <li>
              Completa:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Descripción (obligatorio)</li>
                <li>Monto</li>
                <li>Fecha</li>
                <li>Fecha de vencimiento (opcional)</li>
                <li>Categoría de gasto (obligatorio)</li>
                <li>Proveedor (opcional)</li>
                <li>Notas (opcional)</li>
              </ul>
            </li>
            <li>Puedes adjuntar comprobantes (fotos, PDFs)</li>
          </ol>

          <p className="mt-3">
            <strong>Estados:</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">Borrador</Badge>
            <span>→</span>
            <Badge>Confirmado</Badge>
            <span>→</span>
            <Badge variant="outline">Parcialmente pagado</Badge>
            <span>→</span>
            <Badge>Pagado</Badge>
          </div>
          <div className="flex flex-wrap gap-2 mt-1">
            <Badge variant="destructive">Anulado</Badge>
          </div>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground mt-2">
            <li>
              <strong>Borrador</strong>: se puede editar
            </li>
            <li>
              <strong>Confirmado</strong>: el gasto está registrado, pendiente de pago
            </li>
            <li>
              <strong>Parcialmente pagado</strong>: se aplicó un pago parcial vía orden de pago
            </li>
            <li>
              <strong>Pagado</strong>: el gasto fue pagado completamente
            </li>
          </ul>

          <p className="mt-3">
            <strong>Buscar y filtrar:</strong> en la lista de gastos puedes filtrar por número,{' '}
            <strong>descripción</strong> (texto libre, sin distinguir mayúsculas), proveedor,
            estado, categoría, fecha y vencimiento. Los filtros se pueden combinar entre sí.
          </p>

          <p className="mt-3">
            Además del <strong>Monto</strong>, la lista muestra cuánto se lleva{' '}
            <strong>Pagado</strong> (suma de las órdenes de pago confirmadas) y el{' '}
            <strong>Saldo</strong> pendiente de cada gasto, útil para seguir los gastos parcialmente
            pagados.
          </p>

          <p className="text-sm text-muted-foreground mt-3">
            Las <strong>categorías de gasto</strong> se gestionan desde el botón de configuración en
            la lista de gastos. Los pagos se registran desde{' '}
            <strong>Tesorería → Órdenes de Pago</strong> donde puedes seleccionar gastos pendientes.
          </p>
        </CardContent>
      </Card>

      {/* Puntos de Venta */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Store className="h-5 w-5" />
            Puntos de Venta
          </CardTitle>
          <CardDescription>Configuración de puntos de emisión de comprobantes</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los puntos de venta definen desde dónde se emiten comprobantes de venta (facturas, notas
            de crédito, notas de débito).
          </p>
          <p>
            <strong>Configurar un punto de venta:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Configuración → Comercial → Puntos de Venta</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Punto de Venta</strong>
            </li>
            <li>
              Completa:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Número del punto de venta (ej: 0001)</li>
                <li>Nombre descriptivo</li>
                <li>Tipos de comprobante habilitados (Factura A, B, C, NC, ND)</li>
              </ul>
            </li>
            <li>
              La <strong>numeración</strong> de comprobantes es automática y secuencial por tipo
            </li>
          </ol>

          <p className="text-sm text-muted-foreground mt-3">
            Al crear una factura de venta, debes seleccionar un punto de venta. El sistema asigna
            automáticamente el siguiente número de comprobante disponible.
          </p>
        </CardContent>
      </Card>

      {/* CRM - Contactos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Contact className="h-5 w-5" />
            CRM - Contactos
          </CardTitle>
          <CardDescription>Personas de contacto de tu cartera comercial</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los contactos representan personas individuales asociadas a clientes, proveedores o
            leads. Permiten registrar a las personas con las que interactúas comercialmente.
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Comercial → Contactos</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Contacto</strong>
            </li>
            <li>
              Completa:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Nombre y apellido (obligatorio)</li>
                <li>Email</li>
                <li>Teléfono</li>
                <li>Cargo/posición</li>
                <li>Vinculación: puede asociarse a un cliente (contratista) o a un lead</li>
              </ul>
            </li>
          </ol>
          <p className="text-sm text-muted-foreground">
            Los contactos se vinculan automáticamente al crear leads con persona de contacto.
          </p>
        </CardContent>
      </Card>

      {/* CRM - Leads */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserSearch className="h-5 w-5" />
            CRM - Leads (Oportunidades)
          </CardTitle>
          <CardDescription>Seguimiento de oportunidades comerciales</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los leads representan potenciales clientes que aún no forman parte de tu cartera. Puedes
            hacer seguimiento de cada oportunidad hasta su conversión.
          </p>
          <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
            <li>
              Ve a <strong>Comercial → Leads</strong>
            </li>
            <li>
              Haz clic en <strong>Nuevo Lead</strong>
            </li>
            <li>
              Completa:
              <ul className="list-disc pl-6 mt-1 space-y-1">
                <li>Nombre de la empresa/persona (obligatorio)</li>
                <li>
                  CUIT: si tu empresa tiene una credencial de ARCA activa, aparece el botón{' '}
                  <strong>Consultar en ARCA</strong>, que completa la razón social y la dirección a partir del
                  CUIT (solo los campos que estén vacíos)
                </li>
                <li>Email y teléfono</li>
                <li>
                  Sitio web (opcional): puedes escribirlo sin &quot;https://&quot;. Se ve como enlace en la ficha y pasa al
                  cliente cuando conviertes el lead
                </li>
                <li>Dirección</li>
                <li>Notas / observaciones</li>
                <li>Contacto asociado (opcional)</li>
              </ul>
            </li>
          </ol>

          <p className="mt-3">
            <strong>Estados:</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">Nuevo</Badge>
            <span>→</span>
            <Badge variant="outline">Contactado</Badge>
            <span>→</span>
            <Badge>Convertido</Badge>
          </div>
          <div className="flex flex-wrap gap-2 mt-1">
            <Badge variant="destructive">Descartado</Badge>
            <Badge variant="secondary">Inactivo</Badge>
          </div>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground mt-2">
            <li>
              <strong>Nuevo</strong>: lead recién registrado
            </li>
            <li>
              <strong>Contactado</strong>: se estableció primer contacto. Las propuestas y la negociación se siguen con las{' '}
              <strong>oportunidades</strong> del lead (la negociación es una etapa de la oportunidad, no un estado del lead)
            </li>
            <li>
              <strong>Convertido</strong>: el lead se convirtió en cliente (se crea automáticamente
              el registro de cliente)
            </li>
            <li>
              <strong>Descartado</strong>: el lead no prosperó; siempre lleva un motivo y se puede recuperar
            </li>
            <li>
              <strong>Inactivo</strong>: el lead queda en pausa, sin motivo
            </li>
          </ul>
          <p className="mt-3">
            <strong>Descartar y recuperar un lead:</strong>
          </p>
          <ol className="list-decimal pl-6 space-y-1 text-muted-foreground">
            <li>
              En el menú de acciones de la tabla o en la ficha del lead, elige <strong>Descartar</strong>.
            </li>
            <li>
              Selecciona el <strong>motivo</strong> (obligatorio). Puedes sumar una nota; si eliges
              &quot;Otro&quot;, la nota es obligatoria.
            </li>
            <li>
              El lead sale de Seguimiento y del tablero de oportunidades, y se detienen sus secuencias. No se borra
              nada: el motivo se ve en la tabla, en la ficha y en el historial.
            </li>
            <li>
              Para volver a trabajarlo, filtra la tabla por estado <strong>Descartado</strong> y elige{' '}
              <strong>Recuperar</strong>. Vuelve a Nuevo o Contactado con sus pendientes; las secuencias
              detenidas no se reanudan, puedes iniciarlas de nuevo desde la ficha.
            </li>
          </ol>
          <p className="text-sm text-muted-foreground mt-3">
            Al convertir un lead, el sistema crea automáticamente un registro de cliente con los
            datos del lead; el historial, los compromisos, los correos, los contactos y los
            presupuestos pasan al cliente.
          </p>
          <p className="mt-3">
            <strong>Ficha y seguimiento:</strong>
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              Haz clic en el nombre del lead para abrir su <strong>ficha</strong>, con el historial, los
              compromisos, los correos y los contactos.
            </li>
            <li>
              La tabla muestra el <strong>Próximo paso</strong> (con su fecha, en rojo si venció, o el aviso
              &quot;Sin próximo paso&quot;) y la fecha del <strong>Último contacto</strong>.
            </li>
            <li>
              Usa el filtro de seguimiento para ver solo los leads <strong>Sin próximo paso</strong> o con
              compromisos <strong>Vencidos</strong>.
            </li>
          </ul>
        </CardContent>
      </Card>

      {/* CRM - Seguimiento */}
      <_CrmFollowupGuide />

      {/* CRM - Oportunidades */}
      <_CrmOpportunitiesGuide />

      {/* CRM - Reportes Comerciales */}
      <_CrmReportsGuide />

      {/* CRM - Cotizaciones */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            CRM - Cotizaciones
          </CardTitle>
          <CardDescription>Propuestas comerciales para clientes y leads</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Las cotizaciones están <strong>próximamente disponibles</strong>. Permitirán crear
            propuestas comerciales con líneas de productos, enviarlas a clientes o leads, y
            convertirlas en facturas al ser aceptadas.
          </p>
          <p className="text-sm text-muted-foreground">
            Esta funcionalidad se encuentra en desarrollo.
          </p>
        </CardContent>
      </Card>

      <Separator />

      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription>
          <strong>Relación con otros módulos:</strong>
          <ul className="list-disc pl-6 mt-1 space-y-1">
            <li>
              <strong>Tesorería</strong>: los cobros (recibos) y pagos (órdenes de pago) se
              gestionan desde Tesorería
            </li>
            <li>
              <strong>Contabilidad</strong>: al confirmar facturas, recibos y órdenes de pago se
              generan asientos contables automáticamente (requiere configurar la integración en
              Contabilidad → Configuración)
            </li>
            <li>
              <strong>Órdenes de Compra</strong>: el flujo completo es OC → Remito de Recepción →
              Factura de Compra → Orden de Pago
            </li>
            <li>
              <strong>Almacenes</strong>: los remitos de recepción generan entradas de stock
              automáticamente al confirmarse
            </li>
            <li>
              <strong>CRM</strong>: los leads pueden convertirse en clientes, vinculando
              automáticamente el historial comercial
            </li>
          </ul>
        </AlertDescription>
      </Alert>
    </div>
  );
}
