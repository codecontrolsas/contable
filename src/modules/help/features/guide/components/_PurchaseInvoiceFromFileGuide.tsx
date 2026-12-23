'use client';

import { FileUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

/** Guía de la carga de facturas de compra desde un archivo (PDF o foto) leído con IA */
export function _PurchaseInvoiceFromFileGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileUp className="h-5 w-5" />
          Cargar una factura de compra desde un archivo
        </CardTitle>
        <CardDescription>
          Subí el PDF o la foto de la factura y el sistema completa los datos por vos
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p>
          Si en <strong>Comercial → Compras → Facturas de Compra</strong> ves el botón{' '}
          <strong>Cargar desde archivo</strong>, podés evitar tipear la factura: el sistema lee el
          archivo y arma el formulario. Si el botón aparece <strong>deshabilitado</strong>, la lectura con IA todavía no está configurada en tu empresa: un administrador la configura en <strong>Empresa → Administración → Lectura con IA</strong> (si tenés ese permiso, el enlace <strong>Configurá la lectura con IA</strong> bajo el botón te lleva ahí). Mientras tanto la carga a mano funciona como siempre.
        </p>
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <strong>Importante:</strong> lo que el sistema lee es una propuesta. La factura se guarda
          como <strong>borrador</strong> y siempre tenés que <strong>revisarla</strong> antes de
          confirmarla. Un dato que no se pudo leer queda vacío, nunca se inventa.
        </p>

        <p>
          <strong>Paso a paso:</strong>
        </p>
        <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
          <li>
            Hacé clic en <strong>Cargar desde archivo</strong> (también está en{' '}
            <strong>Nueva Factura</strong>).
          </li>
          <li>Arrastrá el archivo a la zona indicada o elegilo desde tu equipo.</li>
          <li>
            Esperá mientras se lee. Puede tardar un par de minutos y podés{' '}
            <strong>Cancelar</strong> si cambiás de idea.
          </li>
          <li>
            Se abre el formulario con el archivo a la izquierda y los datos leídos a la derecha.
            Compará cada dato con la factura.
          </li>
          <li>
            Corregí lo que haga falta, completá lo que quedó vacío y hacé clic en{' '}
            <strong>Guardar</strong>. El archivo original queda adjunto a la factura.
          </li>
          <li>
            Cuando todo esté bien, confirmá la factura como siempre (Borrador → Confirmada →
            Pagada).
          </li>
        </ol>

        <p>
          <strong>Qué archivos se aceptan:</strong>
        </p>
        <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
          <li>
            <strong>PDF, JPG, PNG o WEBP</strong>, de hasta <strong>10 MB</strong>, de una factura
            por vez.
          </li>
          <li>Las fotos tienen que verse nítidas y completas, sin cortes ni reflejos.</li>
          <li>
            Un PDF con contraseña o dañado no se puede abrir: sacale la contraseña o subí una foto.
          </li>
          <li>
            Si tu sistema lee con MiniMax, Grok o DeepSeek, un PDF que es una <strong>imagen escaneada</strong> no
            se puede leer: el sistema te avisa y, si está disponible, te ofrece leerlo con Claude
            (ver más abajo). Si no te lo ofrece, subí una foto de la factura.
          </li>
          <li>
            Si tu empresa lee con <strong>DeepSeek V4 Pro</strong>, las fotos no se pueden leer (solo
            los PDF): el sistema te avisa y te ofrece leerla con Claude, o podés subir un PDF.
          </li>
          <li>
            Una foto muy pesada puede no poder leerse: el sistema te avisa y te pide una foto de
            menor resolución o un PDF.
          </li>
          <li>
            Una factura de muchas páginas puede ser demasiado larga para leerla de una vez: el
            sistema te avisa y podés cargarla a mano o probar con menos páginas.
          </li>
          <li>
            El archivo se envía a un servicio externo para leerlo (el que se indica en la pantalla).
          </li>
        </ul>

        <p>
          <strong>Qué significa «Revisá este dato»:</strong> aparece debajo de un campo que el
          sistema no pudo leer bien o del que no está seguro (o que quedó vacío). No impide
          guardar: es una señal para que mires ese dato contra la factura. Arriba del formulario
          también se listan todos los datos a revisar.
        </p>

        <p>
          <strong>Avisos que pueden aparecer arriba del formulario:</strong>
        </p>
        <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
          <li>
            <strong>Proveedor desconocido o inactivo:</strong> si el CUIT del emisor no coincide
            con ningún proveedor activo, se avisa y, si tenés permiso para crear proveedores, podés
            darlo de alta desde el aviso con los datos leídos. Si el proveedor existe pero está
            inactivo o bloqueado, se te indica que lo reactives o revises desde Proveedores.
          </li>
          <li>
            <strong>Factura emitida por tu empresa:</strong> corresponde a Ventas, no a Compras. El
            aviso incluye un enlace para ir a cargar una factura de venta.
          </li>
          <li>
            <strong>Factura a nombre de otro CUIT:</strong> revisá que realmente te corresponda.
          </li>
          <li>
            <strong>Esta factura ya está cargada:</strong> hay otra del mismo proveedor, tipo y
            número. Se muestra un enlace (se abre en otra pestaña) para verla. Si intentás guardar
            una repetida, el sistema te avisa que ya existe una factura de ese proveedor con ese
            número. Una nota de crédito sí puede tener el mismo número que una factura.
          </li>
        </ul>

        <p>
          <strong>El total no coincide:</strong> el sistema compara el total que calcula con las
          líneas y percepciones contra el total impreso en la factura. Si la diferencia es mayor a
          $1, al guardar te pregunta si querés <strong>guardarla igual</strong> con el total
          calculado o <strong>volver a revisar</strong>. Casi siempre significa que falta una
          línea, una percepción o que un importe se leyó mal.
        </p>

        <p>
          <strong>Facturas en moneda extranjera:</strong> si la factura está en dólares u otra
          moneda, los importes se <strong>convierten a pesos</strong> con el tipo de cambio.
          Si el sistema lo lee del archivo, lo usa y te pide revisarlo; si no, te lo pide y hasta
          que lo cargues no se muestran las líneas ni se puede guardar. Si lo cambiás, tocá{' '}
          <strong>Volver a convertir</strong>: se vuelven a cargar las líneas y percepciones leídas
          (sin orden de compra). <strong>Revisá siempre el tipo de cambio</strong>, porque de él
          dependen todos los importes en pesos.
        </p>

        <p>
          <strong>Percepciones y tipo de línea:</strong>
        </p>
        <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
          <li>
            Las percepciones de <strong>IVA, Ingresos Brutos y municipales</strong> se cargan en la
            sección <strong>Percepciones</strong>, con tipo, jurisdicción, alícuota, base e importe.
            Si falta algún dato de una percepción, queda marcada para revisar.
          </li>
          <li>
            En las percepciones de Ingresos Brutos, la provincia leída se elige sola en la lista
            (aunque la factura diga, por ejemplo, «Pcia. de Córdoba»). Si no coincide con ninguna,
            queda el texto leído para que la corrijas.
          </li>
          <li>
            Otros tributos que no son percepciones se cargan como una línea{' '}
            <strong>No gravada</strong> y se avisa arriba.
          </li>
          <li>
            Cada línea tiene un <strong>Tipo</strong>: <strong>Gravado</strong> (lleva IVA),{' '}
            <strong>No gravado</strong> o <strong>Exento</strong>. Revisá que sea el correcto: de eso
            depende el IVA.
          </li>
          <li>
            Los descuentos se reparten entre las líneas y se avisa; si no se pueden repartir, te
            pedimos que los restes a mano.
          </li>
          <li>
            Si una <strong>nota de crédito</strong> trae todos los importes en negativo, se cargan
            en positivo y se avisa: el tipo de comprobante ya indica que restan.
          </li>
          <li>
            Si el producto de una línea no se reconoce, podés elegir uno del catálogo: se conserva
            lo leído de esa línea.
          </li>
        </ul>

        <p>
          <strong>Si la lectura falla:</strong> aparece «No pudimos leer la factura» con el motivo
          y estas salidas: <strong>Reintentar</strong>, <strong>Cargar a mano</strong> (con el
          archivo a la vista para ir copiando) o <strong>Elegir otro archivo</strong>.
        </p>

        <p>
          <strong>Leer con otro modelo:</strong> en algunos casos (por ejemplo un PDF escaneado o
          un archivo rechazado) el sistema te ofrece leer con Claude. Eso{' '}
          <strong>siempre te pide autorización</strong> en una ventana, cada vez, porque el archivo
          se envía a otro servicio y puede tener un costo adicional. Nunca se hace solo.
        </p>
      </CardContent>
    </Card>
  );
}
