import type { CrmActivityType, CrmCommitmentParty, CrmCommitmentStatus, CrmEmailStatus, CrmSystemEvent } from '@/generated/prisma/enums';

export type ContactRef = { id: string; name: string } | null;

export type ActivityItem = {
  id: string;
  type: CrmActivityType;
  systemEvent: CrmSystemEvent | null;
  /** ISO 8601 */
  occurredAt: string;
  summary: string;
  agreements: string | null;
  contactId: string | null;
  contact: ContactRef;
  opportunityId: string | null;
};

export type CommitmentItem = {
  id: string;
  description: string;
  party: CrmCommitmentParty;
  /** 'YYYY-MM-DD' */
  dueDate: string;
  /** '<secuencia> <n>/<total>' si el compromiso es el paso de una secuencia */
  sequenceTag: string | null;
  status: CrmCommitmentStatus;
  completedAt: string | null;
  contactId: string | null;
  contact: ContactRef;
  emailId: string | null;
  opportunityId: string | null;
};

export type EmailItem = {
  id: string;
  toEmail: string | null;
  subject: string;
  body: string;
  status: CrmEmailStatus;
  /** 'YYYY-MM-DD' */
  sendOn: string | null;
  sentAt: string | null;
  repliedAt: string | null;
  replySummary: string | null;
  contactId: string | null;
  contact: ContactRef;
  quoteId: string | null;
  opportunityId: string | null;
  createdAt: string;
};

export type EntityFollowup = {
  activities: ActivityItem[];
  commitments: CommitmentItem[];
  emails: EmailItem[];
};

export type QuoteOption = { id: string; number: string; status: string };
