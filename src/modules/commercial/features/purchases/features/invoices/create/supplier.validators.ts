import type { z } from 'zod';
import { createSupplierSchema } from '@/modules/commercial/features/suppliers/shared/validators';

export const newSupplierSchema = createSupplierSchema.pick({
  businessName: true,
  taxId: true,
  taxCondition: true,
});

export type NewSupplierInput = z.infer<typeof newSupplierSchema>;
