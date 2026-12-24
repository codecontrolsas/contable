import type { Prisma } from '@/generated/prisma/client';
import type { prisma } from '@/shared/lib/prisma';

/** A quién pertenece el seguimiento: un lead o un cliente. */
export type FollowupTarget = { kind: 'lead'; id: string } | { kind: 'client'; id: string };

/** Cliente de base de datos: el de Prisma o el de una transacción. */
export type FollowupDb = Prisma.TransactionClient | typeof prisma;
