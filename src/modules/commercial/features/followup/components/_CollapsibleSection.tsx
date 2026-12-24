'use client';

import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

interface Props {
  title: string;
  /** Abierta al cargar en pantallas chicas; desde lg siempre se muestra completa. */
  defaultOpen?: boolean;
  children: ReactNode;
}

/** Sección colapsable solo en móvil: desde lg el botón se oculta y el contenido siempre se ve. */
export function _CollapsibleSection({ title, defaultOpen = false, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-sm font-medium lg:hidden"
      >
        {title}
        <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      <div className={cn('mt-3 lg:mt-0', open ? 'block' : 'hidden lg:block')}>{children}</div>
    </div>
  );
}
