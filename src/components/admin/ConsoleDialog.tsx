'use client';
import { useEffect, useRef, type ReactNode } from 'react';

/** A modal in the console style. Escape and a click on the backdrop close it; focus stays inside while it is open. */
export default function ConsoleDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); }, []);
  return <dialog ref={dialog} className="admin-dialog" aria-labelledby="console-dialog-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="admin-dialog-body">
      <header><h2 id="console-dialog-title">{title}</h2><button type="button" className="owner-button" onClick={onClose}>Close</button></header>
      {children}
    </div>
  </dialog>;
}
