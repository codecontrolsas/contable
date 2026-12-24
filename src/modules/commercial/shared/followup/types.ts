export type { FollowupDb } from '@/shared/lib/followup/events.server';

/** A quién pertenece el seguimiento: un lead o un cliente. */
export type FollowupTarget = { kind: 'lead'; id: string } | { kind: 'client'; id: string };
