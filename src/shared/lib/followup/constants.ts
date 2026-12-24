import type { CrmOpportunityStage, LeadStatus } from '@/generated/prisma/enums';

/** Días sugeridos por defecto hasta el próximo seguimiento. */
export const FOLLOWUP_SUGGESTED_DAYS = 5;
/** Días sin respuesta tras los cuales un correo enviado se considera sin respuesta. */
export const NO_REPLY_AFTER_DAYS = 7;
/** Ventana de "próximos": de mañana a hoy + UPCOMING_DAYS inclusive. */
export const UPCOMING_DAYS = 7;
/** Cantidad máxima de ítems por lista en el widget del dashboard. */
export const DASHBOARD_TOP_ITEMS = 5;
/** Estados de lead que deben tener siempre un próximo paso. */
export const ACTIVE_LEAD_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED'];
/** Días sin movimiento tras los cuales una oportunidad abierta se considera trabada. */
export const OPPORTUNITY_STALLED_DAYS = 14;
/** Días sin respuesta tras los cuales un presupuesto enviado se considera sin respuesta. */
export const QUOTE_NO_REPLY_DAYS = 7;
/** Días hasta el vencimiento en los que un presupuesto se considera por vencer. */
export const QUOTE_EXPIRING_DAYS = 7;
/** Días que las oportunidades ganadas/perdidas siguen visibles en el tablero. */
export const CLOSED_VISIBLE_DAYS = 30;
/** Días antes del vencimiento de un abono en que entra en la ventana de renovación. */
export const RENEWAL_NOTICE_DAYS = 30;
/** Cantidad de meses que muestra la tendencia de los reportes. */
export const REPORT_TREND_MONTHS = 6;
/** Etapas de una oportunidad abierta. */
export const OPEN_OPPORTUNITY_STAGES: CrmOpportunityStage[] = ['CONTACT', 'QUOTE_SENT', 'NEGOTIATION'];
