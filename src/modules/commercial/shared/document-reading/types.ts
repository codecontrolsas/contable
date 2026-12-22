import type { DocumentAiAlternative } from '@/shared/lib/document-ai';

/** Alternativa que se le ofrece al usuario; la pantalla la manda de vuelta solo si la autoriza. */
export interface OfferedAlternative {
  id: DocumentAiAlternative;
  label: string;
}

/** Respuesta de una acción de lectura: lo leído, o el error con la alternativa que se puede ofrecer. */
export type ReadDocumentResult<D> =
  | { ok: true; data: D }
  | { ok: false; error: string; alternative: OfferedAlternative | null };

export interface TotalCheck {
  /** Total de líneas y percepciones, sin el ajuste de centavos hacia el impreso. */
  calculated: number;
  printed: number;
  /** Diferencia en pesos, sin signo. */
  difference: number;
  /** Hasta $1 cuenta como redondeo y se guarda el total impreso. */
  matches: boolean;
}

/** Diferencia máxima (en pesos) entre un total o un IVA impreso y el calculado que se acepta. */
export const PRINTED_TOTAL_TOLERANCE = 1;
