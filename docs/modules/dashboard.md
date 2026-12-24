# Modulo Dashboard

**Ruta:** `/dashboard`
**Archivos:** `src/modules/dashboard/`

---

## KPIs

El dashboard muestra 6 tarjetas KPI para el mes seleccionado:

| KPI | Descripcion | Color |
|-----|-------------|-------|
| Ventas del Mes | Facturas y ND menos NC + cantidad de facturas (sin contar NC) | Verde |
| Compras del Mes | Facturas y ND menos NC + cantidad de facturas (sin contar NC) | Azul |
| Pendiente de Cobro | Saldo de las facturas de venta sin cobrar | Naranja |
| Pendiente de Pago | Saldo de las facturas de compra y gastos sin pagar | Rojo |
| Stock Critico | Productos debajo del minimo configurado | Amarillo |
| Saldo Bancario | Saldo consolidado de todas las cuentas bancarias | Verde/Rojo |

## Graficos

- **Tendencia de Ventas** - Bar chart de los ultimos 6 meses (Recharts)
- **Tendencia de Compras** - Bar chart de los ultimos 6 meses (Recharts)

Ambos **restan** las notas de credito y solo consideran comprobantes CONFIRMED/PAID/PARTIAL_PAID, igual que los reportes comerciales. Lo mismo vale para Rentabilidad, Ventas Semanales y Productos Mas Vendidos (donde tambien se restan las unidades devueltas).

- **Ventas por Cliente** - Torta con el % de ventas de cada cliente
- **Compras por Proveedor** - Torta con el % de compras de cada proveedor

Las tortas usan el rango de meses del selector (3M/6M/12M) terminando en el mes elegido, y **restan** las notas de credito. Muestran los 5 principales y agrupan el resto en "Otros". Quien queda en cero o negativo no aparece. Componente compartido con los reportes comerciales: `shared/components/common/_SharePieChart.tsx` (calculo en `shared/utils/share.ts`).

## Secciones Inferiores

- **Stock Critico** - Top 10 productos con stock por debajo del minimo, ordenados por % de stock (peor primero). Siempre muestra datos actuales independientemente del periodo.
- **Alertas** - Hasta 8 alertas: facturas de venta vencidas, facturas de compra vencidas, gastos vencidos.

## Saldos Pendientes

Pendiente de Cobro/Pago, Alertas, Proximos Vencimientos y los Top 10 de deudas muestran el **saldo** del comprobante, no su total: total menos recibos u ordenes de pago confirmados menos notas de credito aplicadas. Un comprobante sin saldo no aparece ni se cuenta. El calculo esta en `src/modules/dashboard/pending-balance.ts`, sobre `shared/utils/invoice-balance.ts` (el mismo que usan los recibos).

El saldo es siempre el actual: en un periodo historico se ven los comprobantes emitidos hasta ese mes con lo que se debe hoy.

## Filtro de Periodo

El dashboard acepta un parametro `?month=YYYY-MM` en la URL para ver datos historicos.

- Selector con mes y ano
- Botones de navegacion (mes anterior/siguiente)
- Boton "Hoy" para volver al mes actual
- Componente: `_PeriodSelector.tsx`

Para periodos historicos, el corte es al fin del mes seleccionado. Para el mes actual, el corte es hoy.

## Server Actions

| Funcion | Parametros | Descripcion |
|---------|-----------|-------------|
| `getDashboardKPIs` | `period?: string` | 6 KPIs del mes |
| `getSalesTrend` | `period?: string` | 6 meses de ventas |
| `getPurchasesTrend` | `period?: string` | 6 meses de compras |
| `getSalesShareByCustomer` | `period?: string, months?: number` | Total neto vendido por cliente |
| `getPurchasesShareBySupplier` | `period?: string, months?: number` | Total neto comprado por proveedor |
| `getCriticalStockProducts` | - | Top 10 stock critico (siempre actual) |
| `getRecentAlerts` | `period?: string` | Hasta 8 alertas de vencimiento |
| `getFollowupWidget` | - | Resumen de Seguimiento Comercial (vencidos, para hoy, correos por enviar, oportunidades trabadas y los primeros 5 compromisos). Chequea `commercial.followup:view` sin redirect; devuelve `null` (el widget no se muestra) si no hay permiso o el modulo comercial esta desactivado |

## Widget Seguimiento Comercial

Widget `widget-followup` (categoria Comercial, `_FollowupWidget.tsx`). Muestra cuatro contadores (Vencidos, Para hoy, Correos por enviar y Trabadas: oportunidades abiertas trabadas, `FollowupSummary.stalled` = `stalledOpportunities.length` del overview), la lista de hasta `DASHBOARD_TOP_ITEMS` compromisos (vencidos primero, luego los de hoy) con link a la ficha del lead o a la pestaña de seguimiento del cliente, y un link "Ver todo" a `/dashboard/company/commercial/followup`. Antes de leer, llama a `ensureRenewalOpportunities` (CRM Fase 3) para que las renovaciones de abonos que vencen dentro de 30 días ya figuren como oportunidades abiertas (y cuenten en «Trabadas» si corresponde). Consume solo `src/shared/lib/followup` (`getFollowupOverview`); el armado del resumen esta en `followup-summary.ts` (`summarizeFollowup`).
