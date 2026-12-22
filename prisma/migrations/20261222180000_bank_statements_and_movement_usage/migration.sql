-- CreateEnum
CREATE TYPE "bank_movement_pending_document" AS ENUM ('PAYMENT_ORDER', 'RECEIPT');

-- AlterTable
ALTER TABLE "bank_movements" ADD COLUMN     "counterparty_tax_id" TEXT,
ADD COLUMN     "journal_entry_id" UUID,
ADD COLUMN     "pending_document" "bank_movement_pending_document",
ADD COLUMN     "statement_id" UUID;

-- AlterTable
ALTER TABLE "payment_order_payments" ADD COLUMN     "bank_movement_id" UUID;

-- AlterTable
ALTER TABLE "receipt_payments" ADD COLUMN     "bank_movement_id" UUID;

-- CreateTable
CREATE TABLE "bank_statements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "period_from" TIMESTAMP(3),
    "period_to" TIMESTAMP(3),
    "opening_balance" DECIMAL(15,2),
    "closing_balance" DECIMAL(15,2),
    "balance_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bank_statements_company_id_bank_account_id_idx" ON "bank_statements"("company_id", "bank_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_movements_journal_entry_id_key" ON "bank_movements"("journal_entry_id");

-- CreateIndex
CREATE INDEX "bank_movements_statement_id_idx" ON "bank_movements"("statement_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_order_payments_bank_movement_id_key" ON "payment_order_payments"("bank_movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "receipt_payments_bank_movement_id_key" ON "receipt_payments"("bank_movement_id");

-- AddForeignKey
ALTER TABLE "bank_movements" ADD CONSTRAINT "bank_movements_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "bank_statements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_movements" ADD CONSTRAINT "bank_movements_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_payments" ADD CONSTRAINT "receipt_payments_bank_movement_id_fkey" FOREIGN KEY ("bank_movement_id") REFERENCES "bank_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_order_payments" ADD CONSTRAINT "payment_order_payments_bank_movement_id_fkey" FOREIGN KEY ("bank_movement_id") REFERENCES "bank_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enlace de asientos viejos: los movimientos manuales anteriores no guardaban el asiento que generaban.
-- Se enlaza SOLO si el movimiento tiene exactamente un asiento candidato y ese asiento es candidato
-- de exactamente un movimiento (ambigüedad => se deja sin enlazar).
WITH candidates AS (
  SELECT bm.id AS movement_id, je.id AS entry_id
  FROM "bank_movements" bm
  JOIN "bank_accounts" ba ON ba.id = bm.bank_account_id
  JOIN "journal_entries" je
    ON je.company_id = bm.company_id
   AND je.description = 'Mov. bancario - ' || bm.description || ' (' || ba.bank_name || ' - ' || ba.account_number || ')'
   AND je.date::date = bm.date::date
   AND EXISTS (
     SELECT 1 FROM "journal_entry_lines" jl
     WHERE jl.entry_id = je.id
       AND (jl.debit = bm.amount OR jl.credit = bm.amount)
   )
  WHERE bm.journal_entry_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM "bank_movements" other WHERE other.journal_entry_id = je.id)
),
counted AS (
  SELECT movement_id, entry_id,
         count(*) OVER (PARTITION BY movement_id) AS entries_per_movement,
         count(*) OVER (PARTITION BY entry_id) AS movements_per_entry
  FROM candidates
)
UPDATE "bank_movements" bm
SET journal_entry_id = counted.entry_id
FROM counted
WHERE bm.id = counted.movement_id
  AND counted.entries_per_movement = 1
  AND counted.movements_per_entry = 1;
