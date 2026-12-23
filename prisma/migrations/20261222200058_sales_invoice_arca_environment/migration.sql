-- Ambiente de ARCA (HOMOLOGACION | PRODUCCION) que otorgó el CAE de la factura.
-- null = CAE cargado a mano (factura "ya emitida") o anterior a esta columna.
-- AlterTable
ALTER TABLE "sales_invoices" ADD COLUMN     "arca_environment" VARCHAR(15);
