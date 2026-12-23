-- AlterTable
ALTER TABLE "accounting_settings" ADD COLUMN     "rounding_differences_account_id" UUID;

-- AlterTable
ALTER TABLE "receipts" ADD COLUMN     "rounding_adjustment" DECIMAL(15,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payment_orders" ADD COLUMN     "rounding_adjustment" DECIMAL(15,2) NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_rounding_differences_account_id_fkey" FOREIGN KEY ("rounding_differences_account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
