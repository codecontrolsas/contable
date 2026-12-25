-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "discard_note" TEXT,
ADD COLUMN     "discard_reason" "crm_loss_reason",
ADD COLUMN     "discarded_at" TIMESTAMP(3),
ADD COLUMN     "discarded_from" "lead_status";
