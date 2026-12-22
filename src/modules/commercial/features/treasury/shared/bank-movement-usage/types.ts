export type MovementDirection = 'OUTGOING' | 'INCOMING';
export type MovementDocumentKind = 'PAYMENT_ORDER' | 'RECEIPT';

/** paymentId → movementId */
export type MovementChoices = Record<string, string>;

export interface MovementCandidate {
  id: string;
  date: Date;
  description: string;
  amount: number;
  fromStatement: boolean;
  ownEntryNumber: number | null;
}

export interface PaymentMovementOptions {
  paymentId: string;
  amount: number;
  bankLabel: string;
  candidates: MovementCandidate[];
}

export interface MovementPrefill {
  movementId: string;
  bankAccountId: string;
  amount: number;
  date: Date;
  description: string;
  suggestedPartyId: string | null;
  ownEntryNumber: number | null;
}
