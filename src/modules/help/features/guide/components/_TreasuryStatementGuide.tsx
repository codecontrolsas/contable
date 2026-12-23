'use client';

import { FileText, Link2, Receipt } from 'lucide-react';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

/** Guía: resumen bancario y pagos/cobros generados desde movimientos de la cuenta */
export function _TreasuryStatementGuide() {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Cargar resumen bancario
          </CardTitle>
          <CardDescription>
            Subí el resumen del banco y el sistema compara cada renglón con los movimientos de la cuenta
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ol className="list-decimal pl-6 space-y-1 text-muted-foreground">
            <li>
              Entrá al detalle de la cuenta bancaria y tocá <strong>Cargar resumen</strong>.
            </li>
            <li>
              Subí el PDF o la foto del resumen (PDF, JPG, PNG o WEBP). Se lee con la configuración de
              inteligencia artificial de tu empresa, <strong>una hoja por vez</strong>, hasta 8 hojas. Una
              foto cuenta como una hoja. Si una hoja falla, podés <strong>reintentarla</strong>.
            </li>
            <li>
              Si hace falta usar otro modelo o proveedor, el sistema te pide autorización en pantalla. Sin
              tu autorización no se usa. Tu autorización vale para las hojas que faltan de ese resumen.
            </li>
            <li>
              Revisá los renglones, tildá los que querés cargar y tocá <strong>Aplicar</strong>. Un renglón con varios movimientos posibles <strong>no se aplica hasta que elijas cuál</strong>, y los renglones cuya fecha o importe no se pudo leer <strong>no se pueden tildar</strong>: se cargan a mano.
            </li>
          </ol>
          <p>
            <strong>Qué dice cada renglón:</strong>
          </p>
          <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
            <li>
              <strong>Ya registrado:</strong> coincide con un movimiento de la cuenta (mismo importe y
              sentido, hasta 5 días de diferencia). Se concilia y no cambia el saldo.
            </li>
            <li>
              <strong>Nuevo:</strong> no existe todavía. Se crea conciliado. Podés elegir el tipo y la
              cuenta contable (solo cuentas imputables, sin subcuentas); con cuenta contable se genera el
              asiento, sin cuenta el movimiento queda sin asiento. «Orden de pago» solo se ofrece para
              extracciones, transferencias enviadas y débitos; «Recibo», para depósitos y transferencias
              recibidas.
            </li>
            <li>
              <strong>«{'{n}'} posibles: elegir»:</strong> hay más de un movimiento igual de parecido. El
              renglón no se aplica hasta que elijas vos cuál corresponde. Si dos renglones iguales compiten
              por los mismos movimientos, los dos piden elegir. Si todos los posibles ya están en otro
              resumen, el renglón se muestra como «Ya cargado en otro resumen».
            </li>
            <li>
              <strong>Ya cargado en otro resumen:</strong> se saltea, para no duplicar períodos que se
              superponen o un resumen bajado dos veces.
            </li>
            <li>
              <strong>Débito de cheque propio:</strong> se busca el cheque por número e importe y pasa a
              cobrado, sin asiento nuevo (la orden de pago ya lo registró).
            </li>
            <li>
              <strong>«No se pudo leer la fecha/el importe: cargalo a mano»:</strong> el renglón no se
              puede tildar ni se aplica; registralo como movimiento manual.
            </li>
          </ul>
          <Alert>
            <AlertDescription>
              El sistema controla los saldos impresos contra todo el resumen. Solo te pide confirmar si no
              cierran. Si los movimientos de la cuenta cambiaron mientras revisabas, no se aplica nada y
              aparece «Los movimientos de la cuenta cambiaron mientras revisabas. Actualizá el resumen.».
              Aplicar dos veces el mismo archivo se rechaza. Si un renglón queda sin tildar, no se guarda:
              volvé a subir el resumen y lo ya cargado se saltea.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5" />
            Orden de pago o recibo desde un movimiento
          </CardTitle>
          <CardDescription>Para cuando el banco ya movió la plata y falta el documento</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            Los movimientos libres de cuentas <strong>en pesos</strong> pueden quedar marcados como{' '}
            <strong>Falta orden de pago</strong> (egresos) o <strong>Falta recibo</strong> (ingresos).
            Desde el movimiento tocá <strong>Generar orden de pago</strong> o <strong>Generar recibo</strong>:
            se abre el formulario con el movimiento ya cargado como pago por transferencia, y al
            confirmar el documento el movimiento queda tomado por él.
          </p>
          <p>
            <strong>Al confirmar:</strong> si el movimiento tenía su propio asiento, se revierte con un
            contraasiento con la fecha del movimiento (si era un borrador, se elimina). Si ese asiento es de
            un <strong>período cerrado</strong>, no se puede confirmar.
          </p>
          <p>
            <strong>Confirmar de la forma habitual:</strong> si hay un movimiento libre que coincide (misma
            cuenta, mismo importe, ±5 días), se te ofrece usarlo. Ninguna opción viene elegida; con{' '}
            <strong>Crear un movimiento nuevo</strong> todo funciona como siempre.
          </p>
          <p>
            <strong>Anular un recibo:</strong> el movimiento que había tomado se libera y vuelve a{' '}
            <strong>Falta recibo</strong>, sin contramovimiento. Los movimientos que el recibo creó por sí
            mismo siguen generando su contramovimiento.
          </p>
          <p>
            No se pueden usar movimientos de cheques, de cuentas en otra moneda, ya vinculados a un
            documento, reservados por un borrador ni transferencias entre cuentas propias (ya tienen el
            asiento de la transferencia). Un movimiento tomado por un recibo se libera anulando el recibo.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Asignar cuenta contable
          </CardTitle>
          <CardDescription>Dar asiento a un movimiento que no tiene documento (anticipos, comisiones, intereses)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p>
            En un movimiento libre de una cuenta en pesos (también comisiones, intereses y débitos) tocá{' '}
            <strong>Asignar cuenta contable</strong> y elegí la cuenta: se genera el asiento del movimiento.
            Sirve, por ejemplo, para registrar un anticipo hasta que llegue la factura.
          </p>
          <p>
            Solo se ofrecen cuentas imputables (sin subcuentas). No está disponible en movimientos de
            cheques, vinculados a un documento, reservados por un borrador, transferencias entre cuentas
            propias o que ya tienen asiento propio.
          </p>
          <Alert>
            <AlertDescription>
              Si la fecha es de un período contable cerrado (hasta la fecha de cierre inclusive) no se
              genera el asiento y aparece «El período está cerrado hasta el DD/MM/AAAA: no se puede generar
              el asiento del movimiento». Pasa igual al crear un movimiento manual con cuenta o al aplicar
              un renglón del resumen con cuenta.
            </AlertDescription>
          </Alert>
          <p>
            <strong>Importar movimientos desde Excel</strong> ahora requiere permiso de crear en la cuenta
            bancaria.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
