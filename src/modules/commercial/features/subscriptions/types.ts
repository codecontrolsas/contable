import type { CrmSubscriptionStatus, Currency } from '@/generated/prisma/enums';

export type ClientSubscription = {
  id: string;
  name: string;
  amount: number;
  currency: Currency;
  /** 'YYYY-MM-DD' */
  startDate: string;
  /** 'YYYY-MM-DD' */
  endDate: string;
  status: CrmSubscriptionStatus;
  notes: string | null;
  openRenewalId: string | null;
  overdue: boolean;
};
