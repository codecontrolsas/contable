'use client';

import { TriangleAlert } from 'lucide-react';

/** Pista junto a un dato dudoso o vacío. No bloquea el guardado. */
export function _ReviewHint({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
      <TriangleAlert className="h-3 w-3 shrink-0" />
      Revisá este dato
    </p>
  );
}
