-- El número de comprobante es único por tipo: una nota de crédito puede repetir el número de una factura.
-- Solo relaja la restricción anterior; no puede fallar por datos existentes.
DROP INDEX "purchase_invoices_company_id_supplier_id_full_number_key";

CREATE UNIQUE INDEX "purchase_invoices_company_id_supplier_id_voucher_type_full__key" ON "purchase_invoices"("company_id", "supplier_id", "voucher_type", "full_number");
