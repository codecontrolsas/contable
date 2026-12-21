-- Corrige datos generados por errores ya resueltos en la aplicación.

-- 1. Signo de los movimientos de stock: + entrada, - salida.
--    Las facturas de venta y las NC de compra guardaban la salida en positivo.
UPDATE "stock_movements"
SET "quantity" = -"quantity"
WHERE "quantity" > 0
  AND (
    ("type" = 'SALE' AND "reference_type" = 'sales_invoice')
    OR ("type" = 'RETURN' AND "reference_type" = 'purchase_invoice')
  );

-- 2. Bienes de uso con ajustes de valor: el ajuste movía sólo el valor libro.
--    La revaluación va al valor de origen y el deterioro a la amortización acumulada, como en su asiento.
--    Sólo se tocan los bienes desfasados que con esta corrección quedan consistentes.
WITH adjustments AS (
  SELECT "vehicle_id",
         SUM(GREATEST("difference_amount", 0)) AS increase,
         SUM(GREATEST(-"difference_amount", 0)) AS impairment
  FROM "asset_value_adjustments"
  GROUP BY "vehicle_id"
),
fixed AS (
  UPDATE "vehicle_depreciations" d
  SET "gross_value" = d."gross_value" + a.increase,
      "total_depreciated" = d."total_depreciated" + a.impairment
  FROM adjustments a
  WHERE a."vehicle_id" = d."vehicle_id"
    AND ABS(d."gross_value" - d."total_depreciated" - d."current_book_value") > 0.01
    AND ABS(d."gross_value" + a.increase - d."total_depreciated" - a.impairment - d."current_book_value") <= 0.01
  RETURNING d."id", a.impairment
)
UPDATE "depreciation_schedule_entries" e
SET "accumulated_amount" = e."accumulated_amount" + f.impairment
FROM fixed f
WHERE e."depreciation_id" = f."id"
  AND e."is_posted" = false
  AND f.impairment > 0;
