import { Prisma } from '@/generated/prisma/client';
import moment from 'moment';
import { UserFacingError } from '@/shared/utils/action-result';
import { logger } from '@/shared/lib/logger';
import type { prisma } from '@/shared/lib/prisma';

// Tipo para el cliente de transacción de Prisma
export type PrismaTransactionClient = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export type BankMovementEntryInput = {
  companyId: string;
  date: Date;
  description: string;
  amount: number;
  isIncome: boolean;
  bankAccountId: string;
  counterpartAccountId: string;
  bankName: string;
  accountNumber: string;
};

/**
 * La contrapartida tiene que ser una cuenta imputable de la empresa: activa y sin subcuentas.
 * Lo valida el servidor aunque la pantalla ya filtre la lista (movimiento manual, resumen y "Asignar cuenta").
 */
async function assertPostableAccount(tx: PrismaTransactionClient, companyId: string, accountId: string): Promise<void> {
  const account = await tx.account.findFirst({
    where: { id: accountId, companyId },
    select: { code: true, name: true, isActive: true, isLeaf: true },
  });
  // De otra empresa o inexistente: no se muestran su código ni su nombre.
  if (!account) throw new UserFacingError('La cuenta contable elegida no es imputable');
  if (!account.isActive || !account.isLeaf) {
    throw new UserFacingError(`La cuenta ${account.code} ${account.name} no es imputable`);
  }
}

/**
 * Genera asiento contable para un movimiento bancario manual
 */
export async function createJournalEntryForBankMovement(
  input: BankMovementEntryInput,
  tx: PrismaTransactionClient
): Promise<{ id: string; number: number } | null> {
  const { companyId, date, description, amount, isIncome, bankAccountId, counterpartAccountId, bankName, accountNumber } = input;

  // Obtener settings para el siguiente número de asiento
  const settings = await tx.accountingSettings.findUnique({
    where: { companyId },
    select: { lastEntryNumber: true, lockedUntilDate: true },
  });

  if (!settings) {
    logger.warn('No se encontró configuración contable, no se generará asiento', {
      data: { companyId },
    });
    return null;
  }

  await assertPostableAccount(tx, companyId, counterpartAccountId);

  if (settings.lockedUntilDate && moment(date).isSameOrBefore(moment(settings.lockedUntilDate), 'day')) {
    throw new UserFacingError(
      `El período está cerrado hasta el ${moment(settings.lockedUntilDate).format('DD/MM/YYYY')}: no se puede generar el asiento del movimiento`
    );
  }

  const nextNumber = settings.lastEntryNumber + 1;
  const bankLabel = `${bankName} - ${accountNumber}`;

  // Crear asiento:
  // Ingreso (DEPOSIT, TRANSFER_IN, INTEREST):
  //   Debe: Cuenta bancaria (activo aumenta)
  //   Haber: Cuenta contrapartida
  // Egreso (WITHDRAWAL, TRANSFER_OUT, CHECK, DEBIT, FEE):
  //   Debe: Cuenta contrapartida
  //   Haber: Cuenta bancaria (activo disminuye)
  const entry = await tx.journalEntry.create({
    data: {
      companyId,
      number: nextNumber,
      date,
      description: `Mov. bancario - ${description} (${bankLabel})`,
      createdBy: 'system',
      lines: {
        create: isIncome
          ? [
              {
                accountId: bankAccountId,
                debit: new Prisma.Decimal(amount),
                credit: new Prisma.Decimal(0),
                description: `${bankLabel} - ${description}`,
              },
              {
                accountId: counterpartAccountId,
                debit: new Prisma.Decimal(0),
                credit: new Prisma.Decimal(amount),
                description: description,
              },
            ]
          : [
              {
                accountId: counterpartAccountId,
                debit: new Prisma.Decimal(amount),
                credit: new Prisma.Decimal(0),
                description: description,
              },
              {
                accountId: bankAccountId,
                debit: new Prisma.Decimal(0),
                credit: new Prisma.Decimal(amount),
                description: `${bankLabel} - ${description}`,
              },
            ],
      },
    },
  });

  // Actualizar el último número de asiento
  await tx.accountingSettings.update({
    where: { companyId },
    data: { lastEntryNumber: nextNumber },
  });

  logger.info('Asiento contable generado para movimiento bancario', {
    data: { entryId: entry.id, number: nextNumber },
  });

  return { id: entry.id, number: nextNumber };
}
