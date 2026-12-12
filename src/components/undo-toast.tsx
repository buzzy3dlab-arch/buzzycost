'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Undo2, X } from 'lucide-react';

const seconds = 10;

/** The open modal on top, if any: outside it the page is inert, so the toast must live inside it. */
function topLayer() {
  const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter(dialog => dialog.matches(':modal'));
  if (!open.length) return document.body;
  // The page corner is covered by the top modal's backdrop, which belongs to that dialog.
  const hit = document.elementFromPoint(1, 1)?.closest('dialog');
  return hit && open.includes(hit) ? hit : open.at(-1)!;
}

/** "Item excluído · Desfazer" for a few seconds after a deletion. */
export function UndoToast({ message, onUndo, onDone }: { message: string; onUndo: () => void; onDone: () => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(onDone, seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  useEffect(() => {
    const place = () => setHost(topLayer());
    place();
    const observer = new MutationObserver(place);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true });
    return () => observer.disconnect();
  }, []);

  if (!host) return null;
  return createPortal(<div className="undo-toast" role="status">
    <span>{message}</span>
    <button type="button" className="undo-toast-action" onClick={onUndo}><Undo2 aria-hidden="true" /> Desfazer</button>
    <button type="button" className="undo-toast-close" aria-label="Fechar aviso" onClick={onDone}><X aria-hidden="true" /></button>
  </div>, host);
}
