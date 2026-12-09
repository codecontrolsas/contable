'use client';

import { FileSignature } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';

/** Guía de presupuestos de venta: líneas a consumo, versiones, finalizar y facturar */
export function _QuotesGuideSection() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSignature className="h-5 w-5" />
          Presupuestos
        </CardTitle>
        <CardDescription>Cotizar, actualizar lo acordado y facturar lo pendiente</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p>
          <strong>Tipos de línea:</strong> cada línea del presupuesto puede ser:
        </p>
        <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
          <li>
            <strong>Fija:</strong> tiene cantidad vendida (por ejemplo, 12 meses de abono o 2 cuotas de
            implementación). Se factura hasta esa cantidad.
          </li>
          <li>
            <strong>A consumo:</strong> no tiene cantidad (por ejemplo, horas adicionales). Se factura lo que se
            consuma, al precio del presupuesto, las veces que haga falta. No suma al total del presupuesto y en el
            PDF figura como <strong>&quot;Según consumo&quot;</strong>. Solo admite descuento porcentual.
          </li>
        </ul>

        <p>
          <strong>Ejemplo — abono con horas adicionales:</strong>
        </p>
        <ol className="list-decimal pl-6 space-y-2 text-muted-foreground">
          <li>
            Cargá el presupuesto con el abono como línea <strong>Fija</strong> (cantidad 12, USD 560), la
            implementación como <strong>Fija</strong> (cantidad 2, USD 225) y cada tipo de hora como{' '}
            <strong>A consumo</strong> (USD 45, 65, 80).
          </li>
          <li>Enviá el presupuesto y marcalo como Aceptado cuando el cliente lo apruebe.</li>
          <li>
            Cada mes, creá una factura para el cliente: en <strong>Pendiente de presupuestos aceptados</strong>{' '}
            agregá 1 mes de abono y las horas, cargando las horas consumidas.
          </li>
          <li>
            Al <strong>confirmar</strong> la factura se descuenta lo facturado del presupuesto; si la anulás, vuelve a
            quedar pendiente.
          </li>
        </ol>

        <p>
          <strong>Nueva versión:</strong> en un presupuesto Aceptado o Completado, el botón{' '}
          <strong>Nueva versión</strong> permite agregar cantidad a una línea fija (por ejemplo, 12 meses más para
          renovar el abono) y cambiar el precio de cualquier línea, con un motivo opcional. La nueva versión queda
          aceptada directamente; el precio nuevo rige para lo que se facture desde ese momento (las facturas ya
          emitidas no cambian). Un borrador de factura armado antes de la versión no se puede confirmar hasta que
          revises sus precios y lo guardes de nuevo. La versión anterior queda en el <strong>Historial de versiones</strong> del
          detalle, con qué cambió. Si tenés el PDF actualizado, adjuntalo en los documentos del cliente.
        </p>

        <p>
          <strong>Finalizar:</strong> cierra un presupuesto Aceptado aunque queden ítems pendientes (por ejemplo,
          cuando termina el contrato). Sus líneas dejan de ofrecerse al facturar y un borrador que las tenga no se
          puede confirmar. Para reabrirlo, creá una nueva versión que agregue cantidad o cambie algún precio.
        </p>

        <p className="text-sm text-muted-foreground">
          <strong>Vencimiento:</strong> la fecha de vencimiento es la validez de la oferta. Solo vencen los
          presupuestos <strong>Enviados</strong>; uno Aceptado sigue disponible para facturar.
        </p>
        <p className="text-sm text-muted-foreground">
          <strong>Descuentos al facturar por partes:</strong> el descuento porcentual pasa igual a cada factura; el
          descuento en importe se reparte según la cantidad facturada; el descuento global del presupuesto no pasa a
          las facturas.
        </p>
      </CardContent>
    </Card>
  );
}
