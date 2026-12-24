import type { CrmLossReason, Currency, QuoteStatus } from '@/generated/prisma/enums';
import type { OpportunityBoard, OpportunityCard, OpenOpportunityStage } from '@/shared/lib/followup/opportunities.server';
import type { EntityFollowup } from '@/modules/commercial/features/followup/types';

export type { OpportunityBoard, OpportunityCard, OpenOpportunityStage };

export type OpportunityQuote = {
  id: string;
  number: string;
  status: QuoteStatus;
  total: number;
  currency: Currency;
  /** 'YYYY-MM-DD' */
  issueDate: string;
};

export type OpportunityDetail = OpportunityCard & {
  lossReason: CrmLossReason | null;
  lossNote: string | null;
  /** Monto cargado a mano (puede diferir del que muestra la tarjeta, que prefiere el presupuesto vigente) */
  amountManual: number | null;
  currency: Currency;
  /** null si el usuario no tiene permiso para ver presupuestos */
  quotes: OpportunityQuote[] | null;
  /** Presupuestos del mismo lead o cliente que todavía no tienen oportunidad */
  linkableQuotes: OpportunityQuote[] | null;
  /** null si el usuario no tiene permiso para ver Seguimiento */
  followup: EntityFollowup | null;
};

export type EntityOpportunities = { open: OpportunityCard[]; closed: OpportunityCard[] };

export type OwnerOption = { kind: 'lead' | 'client'; id: string; name: string };
