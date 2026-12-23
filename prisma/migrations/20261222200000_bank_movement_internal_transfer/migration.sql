-- Transferencias entre cuentas propias: sus patas (TRANSFER_OUT / TRANSFER_IN) ya tienen el asiento de la
-- transferencia, que no se enlaza al movimiento (es uno para las dos patas). Se marcan para que no se
-- ofrezcan para generar OP/recibo ni para asignarles cuenta contable.
ALTER TABLE "bank_movements" ADD COLUMN "internal_transfer" BOOLEAN NOT NULL DEFAULT false;

-- Movimientos existentes: los que creó createBankTransfer. Se reconocen por la referencia que arma
-- cuando el usuario no carga una (TRF-AAAAMMDD-xxxx) o por el asiento de la transferencia
-- ("Transferencia bancaria - {descripción}" / "Transferencia banco→caja - {descripción}"), misma
-- empresa y misma fecha. Una transferencia con referencia propia y sin asiento no se puede reconocer.
DO $$
DECLARE
  marked integer;
BEGIN
  UPDATE "bank_movements" m
  SET "internal_transfer" = true
  WHERE m."type" IN ('TRANSFER_OUT', 'TRANSFER_IN')
    AND (
      m."reference" ~ '^TRF-[0-9]{8}-[0-9A-Z]+$'
      OR EXISTS (
        SELECT 1
        FROM "journal_entries" je
        WHERE je."company_id" = m."company_id"
          AND je."date" = m."date"
          AND je."description" IN (
            'Transferencia bancaria - ' || m."description",
            'Transferencia banco→caja - ' || m."description"
          )
      )
    );
  GET DIAGNOSTICS marked = ROW_COUNT;
  RAISE NOTICE 'bank_movements marcados como transferencia entre cuentas propias: %', marked;
END $$;
