'use client';

import { FileUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { _SalesFromFileDetails } from './_SalesFromFileDetails';

/** Guía de la carga de facturas de venta ya emitidas desde un archivo (PDF o foto) leído con IA */
export function _SalesInvoiceFromFileGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileUp className="h-5 w-5" />
          Cargar una factura de venta ya emitida desde un archivo
        </CardTitle>
        <CardDescription>
          Subí el PDF o la foto de una factura que ya emitiste y el sistema completa los datos por vos
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p>
          Si en <strong>Ventas → Facturas de Venta</strong> ves el botón{' '}
          <strong>Cargar desde archivo</strong> (también está en <strong>Nueva Factura</strong>), podés
          cargar una factura que <strong>ya emitiste por otro medio</strong>, por ejemplo desde el
          sitio de ARCA (ex AFIP). Si el botón aparece <strong>deshabilitado</strong>, la lectura con IA todavía no está configurada en tu empresa: un administrador la configura en <strong>Configuración → Administración → Lectura con IA</strong> (si tenés ese permiso, el enlace <strong>Configurá la lectura con IA</strong> bajo el botón te lleva ahí). Mientras tanto la carga a mano funciona como siempre.
        </p>
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <strong>Importante:</strong> lo que el sistema lee es una propuesta. La factura se guarda como{' '}
          <strong>borrador</strong> y siempre tenés que <strong>revisarla</strong> antes de confirmarla.
          Un dato que no se pudo leer queda vacío, nunca se inventa.
        </p>

        <p>
          <strong>Qué es una factura «ya emitida»:</strong> es una factura que ya tiene su número y su
          CAE. El sistema <strong>no pide un CAE nuevo ni cambia el número</strong>: usa los del
          archivo. Los ves en el formulario como <strong>Punto de Venta</strong>,{' '}
          <strong>Número</strong>, <strong>CAE</strong> y <strong>Vencimiento del CAE</strong>, y podés
          corregirlos antes de guardar. Si el punto de venta emite con AFIP, el CAE y su vencimiento
          son obligatorios; si no, son opcionales (pero si cargás el CAE tiene que tener 14 dígitos y
          su vencimiento).
        </p>

        <p>
          <strong>Paso a paso:</strong>
        </p>
        <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
          <li>
            Hacé clic en <strong>Cargar desde archivo</strong>.
          </li>
          <li>Arrastrá el archivo a la zona indicada o elegilo desde tu equipo.</li>
          <li>
            Esperá mientras se lee (puede tardar un par de minutos; podés <strong>Cancelar</strong>).
          </li>
          <li>
            Se abre el formulario con el archivo a la izquierda y los datos leídos a la derecha.
            Compará cada dato con la factura.
          </li>
          <li>
            Corregí lo que haga falta, completá lo que quedó vacío y hacé clic en{' '}
            <strong>Guardar Factura</strong>. El archivo original queda adjunto.
          </li>
          <li>
            Cuando todo esté bien, confirmá la factura como siempre (Borrador → Confirmada → Cobrada).
          </li>
        </ol>

        <p>
          <strong>Qué archivos se aceptan:</strong> <strong>PDF, JPG, PNG o WEBP</strong> de hasta{' '}
          <strong>10 MB</strong>, de una factura por vez. Las fotos tienen que verse nítidas y
          completas. Un PDF con contraseña o dañado no se puede abrir, y uno escaneado como imagen
          puede no poder leerse con todos los modelos (el sistema te avisa qué hacer). El archivo se
          envía a un servicio externo para leerlo, <strong>Claude, MiniMax, Grok o DeepSeek</strong>, según lo que
          haya configurado tu empresa (se indica en la pantalla).
        </p>

        <p>
          <strong>Qué hacer con lo que se confirma:</strong> al confirmar, la factura se comporta como
          cualquier otra: <strong>descuenta stock</strong> y <strong>genera el asiento contable</strong>.
          Si la mercadería ya salió antes con un remito que no está vinculado a esta factura, revisá el
          stock después de confirmar, porque se descontaría dos veces.
        </p>

        <_SalesFromFileDetails />
      </CardContent>
    </Card>
  );
}
