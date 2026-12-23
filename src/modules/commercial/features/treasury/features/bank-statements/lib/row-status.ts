import type { AmbiguousOption, ReviewRow } from '../review.server';
import { hasNoFreeOption } from './build-apply-input';

/** Estado de un renglón del resumen en la revisión. `options`: los movimientos libres del renglón ambiguo. */
export function statementRowStatus(row: ReviewRow, options: AmbiguousOption[]): string {
  const { match } = row;
  switch (match.kind) {
    case 'ALREADY_RECORDED':
      return `Ya registrado: ${match.label}`;
    case 'ALREADY_IN_STATEMENT':
      return 'Ya cargado en otro resumen';
    case 'AMBIGUOUS':
      if (hasNoFreeOption(row, options)) return 'Ya cargado en otro resumen';
      return options.length === 1 ? '1 posible: elegir' : `${options.length} posibles: elegir`;
    case 'OWN_CHECK':
      return `Cheque propio N° ${row.checkNumber ?? ''}`.trim();
    case 'OWN_CHECK_NOT_FOUND':
      return `Cheque propio N° ${row.checkNumber ?? ''}: no está entre los entregados, se carga como débito`;
    default:
      return 'Nuevo';
  }
}
