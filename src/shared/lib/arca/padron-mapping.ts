import type { CustomerTaxCondition } from '@/generated/prisma/enums';

/** Parte de la respuesta del padrón (constancia de inscripción) que alcanza para inferir la condición de IVA. */
interface PadronImpuesto {
  idImpuesto?: number;
}

export interface PadronPersona {
  datosMonotributo?: unknown;
  datosRegimenGeneral?: { impuesto?: PadronImpuesto | PadronImpuesto[] };
}

/** Infiere la condición frente al IVA a partir de la respuesta del padrón. */
export function inferTaxConditionFromPadron(persona: PadronPersona): CustomerTaxCondition {
  if (persona.datosMonotributo && Object.keys(persona.datosMonotributo as object).length > 0) {
    return 'MONOTRIBUTISTA';
  }
  // El parser SOAP devuelve un objeto suelto cuando hay un único impuesto
  const raw = persona.datosRegimenGeneral?.impuesto;
  const impuestos: PadronImpuesto[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (impuestos.some((i) => i.idImpuesto === 30)) return 'RESPONSABLE_INSCRIPTO'; // 30 = IVA
  if (impuestos.some((i) => i.idImpuesto === 32)) return 'EXENTO'; // 32 = IVA exento
  return 'CONSUMIDOR_FINAL';
}
