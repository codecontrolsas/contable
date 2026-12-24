'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

import { _Board } from '../board/components/_Board';
import type { OpportunityBoard } from '../types';
import { _OpportunitySheet } from './_OpportunitySheet';

/**
 * El tablero con su panel lateral. La oportunidad abierta vive en la URL (`?open=<id>`) para poder
 * enlazarla desde Seguimiento y el widget; abrir y cerrar solo reescribe la URL (sin recargar el servidor).
 */
export function _BoardWithPanel({ initialBoard }: { initialBoard: OpportunityBoard }) {
  const pathname = usePathname();
  const openId = useSearchParams().get('open');

  const setOpen = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(window.location.search);
      if (id) params.set('open', id);
      else params.delete('open');
      const query = params.toString();
      window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
    },
    [pathname]
  );

  return (
    <>
      <_Board initialBoard={initialBoard} onOpen={setOpen} />
      <_OpportunitySheet opportunityId={openId} onClose={() => setOpen(null)} />
    </>
  );
}
