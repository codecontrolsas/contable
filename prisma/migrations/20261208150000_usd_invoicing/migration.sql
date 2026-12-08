-- AlterTable
ALTER TABLE "sales_invoices" ADD COLUMN     "currency" "currency" NOT NULL DEFAULT 'ARS',
ADD COLUMN     "exchange_rate" DECIMAL(18,6),
ADD COLUMN     "foreign_total" DECIMAL(15,2),
ADD COLUMN     "generated_by_receipt_id" UUID;

-- AlterTable
ALTER TABLE "receipt_items" ADD COLUMN     "exchange_difference" DECIMAL(15,2),
ADD COLUMN     "exchange_rate" DECIMAL(18,6),
ADD COLUMN     "foreign_amount" DECIMAL(15,2);

-- CreateIndex
CREATE INDEX "sales_invoices_generated_by_receipt_id_idx" ON "sales_invoices"("generated_by_receipt_id");

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_generated_by_receipt_id_fkey" FOREIGN KEY ("generated_by_receipt_id") REFERENCES "receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

