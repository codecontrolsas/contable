import { Mail, MapPin, MessageCircle, Phone, StickyNote, Users, Cog, type LucideIcon } from 'lucide-react';
import type { CrmActivityType } from '@/generated/prisma/enums';

export const activityIcons: Record<CrmActivityType, LucideIcon> = {
  CALL: Phone,
  MEETING: Users,
  VISIT: MapPin,
  EMAIL: Mail,
  WHATSAPP: MessageCircle,
  NOTE: StickyNote,
  SYSTEM: Cog,
};

/** Tipos que se pueden cargar a mano, en el orden en que se muestran. */
export const MANUAL_ACTIVITY_TYPES: Exclude<CrmActivityType, 'SYSTEM'>[] = [
  'CALL', 'MEETING', 'VISIT', 'EMAIL', 'WHATSAPP', 'NOTE',
];
