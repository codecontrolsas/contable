import type { prisma } from '@/shared/lib/prisma';

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Deshace el depósito de un cheque que se rechaza o se anula: elimina el movimiento bancario
 * y descuenta su importe del saldo de la cuenta, que se había sumado al depositarlo.
 */
export async function revertCheckDeposit(tx: TransactionClient, bankMovementId: string | null): Promise<void> {
  if (!bankMovementId) return;

  const movement = await tx.bankMovement.delete({
    where: { id: bankMovementId },
    select: { bankAccountId: true, amount: true },
  });

  await tx.bankAccount.update({
    where: { id: movement.bankAccountId },
    data: { balance: { decrement: movement.amount } },
  });
}
