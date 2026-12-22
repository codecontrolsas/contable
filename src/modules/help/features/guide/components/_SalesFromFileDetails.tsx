'use client';

/** Qué se revisa, avisos, bloqueos, total impreso, edición y permisos de la carga de ventas desde archivo */
export function _SalesFromFileDetails() {
  return (
    <>
      <p>
        <strong>Qué se revisa:</strong> debajo de un campo que no se pudo leer bien o quedó vacío
        aparece <strong>«Revisá este dato»</strong>. No impide guardar: es una señal para mirarlo
        contra la factura. Arriba del formulario se listan todos los datos a revisar.
      </p>

      <p>
        <strong>Avisos que pueden aparecer arriba del formulario:</strong>
      </p>
      <ul className="list-disc pl-6 space-y-1 text-muted-foreground">
        <li>
          <strong>Falta el punto de venta:</strong> si el punto de venta de la factura no está entre
          tus puntos de venta activos, se avisa con un enlace a <strong>Puntos de venta</strong>. El
          punto de venta no se crea desde esta pantalla: crealo o elegí otro en el formulario.
        </li>
        <li>
          <strong>Falta el cliente:</strong> si el CUIT del receptor no coincide con ningún cliente,
          se avisa y, si tenés permiso para crear clientes, podés tocar <strong>Crear cliente</strong>{' '}
          (con nombre, CUIT y condición frente al IVA leídos, que podés corregir). Si la factura es a
          consumidor final sin CUIT, elegí o creá un cliente a mano: el sistema no inventa uno.
        </li>
        <li>
          <strong>Esta factura ya está cargada:</strong> hay otra con el mismo tipo, punto de venta y
          número. Se muestra un enlace (en otra pestaña) para verla, y el sistema no deja guardar una
          repetida.
        </li>
        <li>
          <strong>Factura recibida por tu empresa:</strong> si el receptor es tu empresa, corresponde
          a Compras. El aviso trae un enlace para cargarla allí.
        </li>
        <li>
          <strong>Emitida por otro CUIT:</strong> revisá que te corresponda. No impide guardar.
        </li>
      </ul>

      <p>
        <strong>Qué no se puede cargar desde un archivo:</strong> por ahora se bloquea el guardado,
        con el motivo a la vista, cuando la factura trae <strong>percepciones</strong>,{' '}
        <strong>importes no gravados o exentos</strong>, es un <strong>recibo</strong> o está en una
        moneda que no es pesos ni dólares. En esos casos cargala a mano.
      </p>

      <p>
        <strong>Líneas y productos:</strong> la factura de venta necesita un producto en cada línea. Las
        líneas sin producto se pueden completar de una vez con{' '}
        <strong>Aplicar a las líneas sin producto</strong>. En una <strong>factura B</strong> el precio
        impreso ya incluye IVA; la alícuota sale del producto elegido o, si no hay, es 21 % y la línea
        queda marcada para revisar. Una nota de crédito con importes en negativo se carga en
        positivo, con aviso. Los descuentos se cargan como descuento general.
      </p>

      <p>
        <strong>Total impreso:</strong> el sistema compara el total que calcula con el impreso en la
        factura. En <strong>pesos</strong>, una diferencia de hasta <strong>$1</strong> se ajusta sola
        y se guarda el total impreso; si es mayor, al guardar te pide{' '}
        <strong>confirmar</strong> (guardarla igual con el total calculado o volver a revisar). En{' '}
        <strong>dólares</strong> solo se compara: no se ajusta. Si el total se leyó mal, podés
        corregirlo en el campo <strong>Total impreso</strong>. En dólares el tipo de cambio sale del
        archivo; si no está, tenés que cargarlo vos (no se usa la cotización del día).
      </p>

      <p>
        <strong>Si la lectura falla:</strong> aparece «No pudimos leer la factura» con el motivo y
        estas salidas: <strong>Reintentar</strong>, <strong>Cargar a mano</strong> o{' '}
        <strong>Elegir otro archivo</strong>. Con <strong>Cargar a mano</strong> el archivo queda a
        la vista para ir copiando los datos, y se adjunta igual a la factura al guardarla.
      </p>

      <p>
        <strong>Leer con otro modelo:</strong> en algunos casos el sistema te ofrece leer con otro
        modelo. Eso <strong>siempre te pide autorización</strong> en una ventana, cada vez, porque el
        archivo se envía a otro servicio y puede tener un costo adicional. Nunca se hace solo.
      </p>

      <p>
        <strong>Editar el borrador:</strong> mientras la factura está en borrador la podés editar. Si
        tiene CAE, el <strong>número, el punto de venta y el CAE quedan fijos</strong> y no se puede
        cambiar el tipo de comprobante; el resto (líneas, fechas, notas) sí se puede corregir.
      </p>

      <p>
        <strong>Permisos:</strong> para leer, guardar y adjuntar el archivo hace falta poder{' '}
        <strong>crear facturas de venta</strong>; para <strong>Crear cliente</strong> desde el aviso,
        poder crear clientes.      </p>
    </>
  );
}
