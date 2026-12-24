'use client';

import type { ReactNode } from 'react';

import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { cn } from '@/shared/lib/utils';

interface Props {
  title: string;
  description?: string;
  count: number;
  emptyText: string;
  /** Resalta el contador (vencidos). */
  tone?: 'danger' | 'default';
  children: ReactNode;
}

/** Una sección de la pantalla Seguimiento: título con conteo, filas o estado vacío. */
export function _FollowupSectionList({ title, description, count, emptyText, tone = 'default', children }: Props) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          {title}
          <Badge variant={count > 0 && tone === 'danger' ? 'destructive' : 'secondary'}>{count}</Badge>
        </CardTitle>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </CardHeader>
      <CardContent className={cn(count === 0 && 'pt-0')}>
        {count === 0 ? <p className="text-sm text-muted-foreground">{emptyText}</p> : <ul className="divide-y">{children}</ul>}
      </CardContent>
    </Card>
  );
}
