import type { CustomerTaxCondition } from '@/generated/prisma/enums';

/** Parte de la respuesta del padrón (constancia de inscripción) que alcanza para inferir la condición de IVA. */
export interface PadronPersona {
  datosMonotributo?: unknown;
  datosRegimenGeneral?: { impuesto?: Array<{ idImpuesto?: number }> };
}

/** Infiere la condición frente al IVA a partir de la respuesta del padrón. */
export function inferTaxConditionFromPadron(persona: PadronPersona): CustomerTaxCondition {
  if (persona.datosMonotributo && Object.keys(persona.datosMonotributo as object).length > 0) {
    return 'MONOTRIBUTISTA';
  }
  const impuestos = persona.datosRegimenGeneral?.impuesto ?? [];
  if (impuestos.some((i) => i.idImpuesto === 30)) return 'RESPONSABLE_INSCRIPTO'; // 30 = IVA
  if (impuestos.some((i) => i.idImpuesto === 32)) return 'EXENTO'; // 32 = IVA exento
  return 'CONSUMIDOR_FINAL';
}
