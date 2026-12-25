import { Globe, Mail, MapPin, Phone } from 'lucide-react';

import { websiteLabel } from '@/shared/utils/website';
import type { LeadDetailData } from '../actions.server';

type Props = { lead: Pick<LeadDetailData, 'email' | 'phone' | 'website' | 'address' | 'notes'> };

/** Datos de contacto de la empresa y las notas libres del lead, en un bloque compacto bajo el título. */
export function _LeadDetails({ lead }: Props) {
  const items = [
    { key: 'email', icon: Mail, value: lead.email, href: lead.email ? `mailto:${lead.email}` : undefined },
    { key: 'phone', icon: Phone, value: lead.phone, href: lead.phone ? `tel:${lead.phone}` : undefined },
    {
      key: 'website',
      icon: Globe,
      value: lead.website && websiteLabel(lead.website),
      href: lead.website ?? undefined,
      external: true,
    },
    { key: 'address', icon: MapPin, value: lead.address, href: undefined },
  ].filter((item) => !!item.value);
  const notes = lead.notes?.trim();
  if (items.length === 0 && !notes) return null;

  return (
    <div className="space-y-1.5 text-sm text-muted-foreground">
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {items.map(({ key, icon: Icon, value, href, external }) => (
            <li key={key} className="flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {href ? (
                <a
                  href={href}
                  className="hover:text-foreground hover:underline"
                  {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
                >
                  {value}
                </a>
              ) : (
                <span>{value}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {notes && (
        <p className="max-h-24 max-w-prose overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-2 text-foreground">
          {notes}
        </p>
      )}
    </div>
  );
}
