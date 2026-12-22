'use client';

/** Qué se revisa, avisos, bloqueos, total impreso, edición y permisos de la carga de ventas desde archivo */
export function _SalesFromFileDetails() {
  return (
    <>
      <p>
        <strong>Qué se revisa:</strong> debajo de un campo que no se pudo leer bien o quedó vacío
        aparece <strong>«Revisá este dato»</strong>. No impide guardar: es una señal para mirarlo
        contra la factura. Arriba del formulario se listan todos los datos a revisar. Por ejemplo, si
        se leyó el CAE pero no su vencimiento, el CAE queda marcado y el vencimiento vacío.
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
        <strong>Qué todavía no se puede cargar:</strong> por ahora no se pueden cargar facturas de
        venta que traen <strong>percepciones</strong>, <strong>importes no gravados o exentos</strong>{' '}
        o están en una moneda que no es pesos ni dólares, ni <strong>recibos</strong> ni facturas de
        letra <strong>M</strong> o <strong>E</strong>. Si el archivo es uno de esos, el guardado se
        bloquea con el motivo a la vista. Si el bloqueo salió de un dato que se leyó mal (por ejemplo,
        la factura no tiene percepciones), tocá <strong>Cargar a mano con el archivo</strong> en el
        mismo aviso: se abre el formulario vacío, con el archivo a la vista, y se adjunta al guardar.
      </p>

      <p>
        <strong>Líneas y productos:</strong> la factura de venta necesita un producto en cada línea. Las
        líneas sin producto se pueden completar de una vez con{' '}
        <strong>Aplicar a las líneas sin producto</strong>. En una <strong>factura B</strong> el precio
        impreso ya incluye IVA; la alícuota sale del producto elegido o, si no hay, es 21 % y la línea
        queda marcada para revisar. Una nota de crédito con importes en negativo se carga en
        positivo, con aviso. Los renglones de descuento se cargan como descuento general. Si una
        línea trae una <strong>bonificación</strong> (cantidad × precio da más que el importe de la
        línea), la diferencia se carga como descuento de esa línea y la línea queda marcada para
        revisar.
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
        <strong>Cargar a mano sin archivo:</strong> en la pantalla para subir el archivo también está{' '}
        <strong>Cargar a mano</strong>. Abre el mismo formulario de factura ya emitida, vacío y sin
        archivo: escribís el número, el CAE y su vencimiento tal como figuran en la factura. No es la
        carga de una factura nueva: el sistema no le asigna el próximo número.
      </p>

      <p>
        <strong>Leer con otro modelo:</strong> en algunos casos el sistema te ofrece leer con otro
        modelo. Eso <strong>siempre te pide autorización</strong> en una ventana, cada vez, porque el
        archivo se envía a otro servicio y puede tener un costo adicional. Nunca se hace solo.
      </p>

      <p>
        <strong>Editar el borrador:</strong> mientras la factura está en borrador la podés editar. Si
        tiene CAE, también podés corregir el <strong>número, el punto de venta, el tipo de comprobante,
        el CAE y su vencimiento</strong> (por ejemplo, si se leyó mal un dígito). Se aplican los mismos
        controles que al cargarla. <strong>Al confirmarla quedan fijos</strong>.
      </p>

      <p>
        <strong>Permisos:</strong> para leer, guardar y adjuntar el archivo hace falta poder{' '}
        <strong>crear facturas de venta</strong>; para <strong>Crear cliente</strong> desde el aviso,
        poder crear clientes.      </p>
    </>
  );
}
