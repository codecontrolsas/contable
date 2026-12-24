import type { LeadStatus } from '@/generated/prisma/enums';

/** Días sugeridos por defecto hasta el próximo seguimiento. */
export const FOLLOWUP_SUGGESTED_DAYS = 5;
/** Días sin respuesta tras los cuales un correo enviado se considera sin respuesta. */
export const NO_REPLY_AFTER_DAYS = 7;
/** Ventana de "próximos": de mañana a hoy + UPCOMING_DAYS inclusive. */
export const UPCOMING_DAYS = 7;
/** Cantidad máxima de ítems por lista en el widget del dashboard. */
export const DASHBOARD_TOP_ITEMS = 5;
/** Estados de lead que deben tener siempre un próximo paso. */
export const ACTIVE_LEAD_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'NEGOTIATING'];
