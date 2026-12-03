'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './ui/button';

export function CatalogDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="publication-dialog" aria-labelledby={titleId} onClose={onClose}>
    <section className="panel">
      <div className="panel-head">
        <h2 id={titleId}>{title}</h2>
        <Button onClick={() => dialog.current?.close()}>Fechar</Button>
      </div>
      {children}
    </section>
  </dialog>;
}
