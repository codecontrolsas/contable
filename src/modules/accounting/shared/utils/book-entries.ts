import { Prisma } from '@/generated/prisma/client';
import type { JournalEntryStatus } from '@/generated/prisma/enums';

/**
 * Asientos que forman parte de los libros.
 *
 * Al anular un asiento, el original queda en REVERSED y se registra un contraasiento POSTED.
 * Los dos cuentan: juntos suman cero. Si sólo se sumara POSTED, el contraasiento quedaría
 * suelto y la anulación restaría el importe dos veces. Los borradores (DRAFT) nunca cuentan.
 */
export const BOOK_ENTRY_STATUSES: JournalEntryStatus[] = ['POSTED', 'REVERSED'];

/** La misma condición para consultas SQL en las que `journal_entries` tiene el alias `je` */
export const IN_BOOKS = Prisma.sql`je.status IN ('POSTED', 'REVERSED')`;
