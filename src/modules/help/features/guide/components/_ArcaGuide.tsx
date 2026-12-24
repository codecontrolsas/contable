'use client';

import { ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

/** Guía de la factura electrónica con ARCA (ex AFIP): alta del certificado, emisión y correcciones */
export function _ArcaGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" />
          Factura electrónica con ARCA
        </CardTitle>
        <CardDescription>
          Emití facturas con número oficial y CAE directamente desde el sistema
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p>
          Cuando un punto de venta está habilitado para factura electrónica, al <strong>confirmar</strong> una
          factura el sistema la envía a ARCA y recibe el <strong>número oficial</strong> y el{' '}
          <strong>CAE</strong>. No hace falta entrar al sitio de ARCA para emitirla.
        </p>

        <p>
          <strong>1. Configurar el certificado</strong> (una sola vez; lo hace quien administra la empresa) en{' '}
          <strong>Configuración → Comercial → ARCA</strong>. Antes, revisá que la empresa tenga el <strong>CUIT completo</strong>{' '}
          (11 dígitos, con el verificador): si falta o está mal, la pantalla lo avisa y no deja generar ni importar
          el certificado hasta corregirlo con el enlace del aviso.
        </p>
        <ol className="list-decimal pl-6 space-y-1 text-muted-foreground">
          <li>
            Elegí el ambiente (<strong>Homologación</strong> para pruebas o <strong>Producción</strong> para
            facturar de verdad), escribí un alias y tocá <strong>Generar solicitud (.csr)</strong>. Se descarga
            un archivo .csr.
          </li>
          <li>
            Ingresá al sitio de ARCA con tu clave fiscal. En Producción abrí{' '}
            <strong>Administración de Certificados Digitales</strong>; en Homologación se usa el servicio{' '}
            <strong>WSASS</strong>. Creá un certificado nuevo y subí el .csr.
          </li>
          <li>
            En <strong>Administrador de Relaciones de Clave Fiscal</strong> asociá el certificado al servicio{' '}
            <strong>wsfe</strong> (facturación electrónica) y, si querés consultar clientes por CUIT, también a{' '}
            <strong>ws_sr_constancia_inscripcion</strong>.
          </li>
          <li>Descargá el certificado (.crt) que te entrega ARCA.</li>
          <li>
            Volvé al sistema, tocá <strong>Cargar certificado</strong> en la tarjeta del ambiente, subí el .crt y
            luego <strong>Activar</strong>. Con <strong>Probar conexión</strong> verificás que todo funcione. Si la
            tarjeta ya tiene un certificado, el botón dice <strong>Reemplazar certificado</strong>. No se puede
            cargar un certificado vencido.
          </li>
        </ol>
        <p className="text-sm text-muted-foreground">
          <strong>Probá primero en Homologación, pero en una base de prueba</strong> (una copia local o de
          pruebas), nunca sobre los datos reales de la empresa: los números que da Homologación no son los de
          Producción y después chocarían con la numeración real del punto de venta. Las facturas autorizadas en
          Homologación se ven como <strong>Homologación</strong> y su PDF dice{' '}
          <strong>HOMOLOGACIÓN — sin validez fiscal</strong>, sin código QR.
        </p>
        <p className="text-sm text-muted-foreground">
          El certificado vence: la tarjeta muestra la fecha y avisa cuando faltan menos de 30 días. Antes de que venza, generá uno nuevo. Si ya tenés certificado y clave, usá la opción <strong>Ya tengo certificado y clave</strong> en lugar de generar la solicitud.
        </p>

        <p>
          <strong>2. Habilitar el punto de venta:</strong> en <strong>Configuración → Comercial → Puntos de Venta</strong>, activá{' '}
          <strong>Habilitado en AFIP</strong> en el punto de venta que dio de alta ARCA para web services (solo
          se puede con una credencial activa). Mientras tenga borradores sin CAE no se puede cambiar esta opción:
          confirmalos o anulalos antes. Si el punto de venta ya tiene comprobantes numerados, el sistema te avisa:
          desde ese momento los números los asigna ARCA y, si su numeración no coincide con la del sistema, la
          confirmación va a fallar. Lo más seguro es usar un punto de venta nuevo, dado de alta solo para factura
          electrónica.
        </p>

        <p>
          <strong>3. Qué cambia al confirmar:</strong>
        </p>
        <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
          <li>
            Los borradores de un punto de venta electrónico no tienen número: figuran como{' '}
            <strong>NNNN-BORRADOR</strong>. El número aparece al confirmar.
          </li>
          <li>
            Si ARCA <strong>autoriza</strong>, la factura queda confirmada con su número y CAE.
          </li>
          <li>
            Si ARCA <strong>rechaza</strong> (por ejemplo, por una fecha fuera de plazo o un dato del cliente),
            se muestra el motivo y la factura sigue como <strong>borrador</strong>: corregí el dato y volvé a
            confirmar. Si la conexión se corta o la confirmación tarda demasiado, volvé a confirmar{' '}
            <strong>sin modificar la factura</strong>: si ARCA llegó a autorizarla, el sistema recupera el CAE sin
            emitir otra.
          </li>
          <li>
            Mientras tanto, ese borrador <strong>no se puede editar ni anular</strong> (el sistema avisa que tiene
            una autorización pendiente en ARCA): confirmalo para recuperarla. Si algo cambió desde el envío (por
            ejemplo, el documento del cliente), el sistema lo indica para que restaures el dato antes de confirmar.
            Si al volver a confirmar resulta que ARCA no la había autorizado, el bloqueo se levanta aunque la
            confirmación falle (por ejemplo, por la fecha): ya podés corregir o anular el borrador.
          </li>
          <li>
            La fecha de emisión tiene que estar cerca de hoy: hasta 5 días si vendés productos y hasta 10 si
            incluye servicios.
          </li>
          <li>Las facturas en dólares se emiten en pesos, con la cotización indicada en la factura.</li>
          <li>
            Las notas por <strong>diferencia de cambio</strong> que genera un recibo también se autorizan en ARCA
            al confirmarlo, si la factura es de un punto de venta electrónico y la empresa tiene la conexión con
            ARCA activa (si no, se generan sin CAE, como siempre). Si una de las notas no se puede autorizar, el
            recibo no se confirma; al volver a confirmarlo (aunque sea otro día), las notas que ARCA ya había
            autorizado se recuperan con su fecha original.
          </li>
        </ul>

        <p>
          <strong>4. Una factura autorizada no se anula.</strong> Es una regla de ARCA: para corregirla emití una{' '}
          <strong>nota de crédito</strong> asociada a esa factura (también se autoriza en ARCA al confirmarla).
        </p>

        <p>
          <strong>5. Dónde ver el estado:</strong> en el listado de facturas, la columna <strong>ARCA</strong>{' '}
          muestra <strong>Autorizada</strong> (tiene CAE), <strong>Homologación</strong> (CAE de pruebas, sin
          validez fiscal) o <strong>Borrador</strong> (todavía no se envió). El
          PDF de una factura autorizada incluye el <strong>CAE</strong> y un <strong>código QR</strong> que
          abre el comprobante en ARCA. En <strong>Configuración → Comercial → ARCA</strong> también ves los últimos pedidos
          enviados y sus resultados.
        </p>

        <p>
          <strong>6. Clientes:</strong> al crear un cliente, escribí el CUIT y tocá{' '}
          <strong>Consultar en ARCA</strong> para completar razón social, condición de IVA y domicilio. El botón
          aparece solo si la empresa tiene la conexión con ARCA activa.
        </p>
      </CardContent>
    </Card>
  );
}
