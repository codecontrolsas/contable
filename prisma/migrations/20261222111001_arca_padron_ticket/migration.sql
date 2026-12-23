-- AlterTable
ALTER TABLE "arca_credentials" ADD COLUMN     "padron_sign" TEXT,
ADD COLUMN     "padron_token" TEXT,
ADD COLUMN     "padron_token_expiry" TIMESTAMP(3);
