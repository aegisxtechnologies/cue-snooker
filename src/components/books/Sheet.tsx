'use client';

import type { ReactNode } from 'react';
import { useDialog } from '@/lib/useDialog';

/** A bottom sheet on a phone-width screen and a centred card on a wide one, closed by Escape or a tap outside. */
export default function Sheet({ label, onClose, children, wide = false }: { label: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useDialog(onClose);
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/60" onClick={onClose}>
      <div
        ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
        className={`w-full ${wide ? 'sm:w-[520px]' : 'sm:w-[420px]'} max-h-[92vh] overflow-y-auto rounded-t-xl sm:rounded-xl border border-border bg-primary p-5 outline-none`}
        onClick={event => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
