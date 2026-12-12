'use client';

import { AlertTriangle, ChevronRight } from 'lucide-react';
import type { AttentionItem } from '../attention';

/** Shows the most urgent unread notice on the calculator. */
export function AttentionStrip({ items, onOpen, onShowAll }: {
  items: AttentionItem[]; onOpen: (item: AttentionItem) => void; onShowAll: () => void;
}) {
  const urgent = items.filter(item => item.severity !== 'low');
  if (!urgent.length) return null;
  const [first] = urgent;
  return <section className="attention-strip" aria-labelledby="attention-strip-title" data-severity={first.severity}>
    <AlertTriangle aria-hidden="true" />
    <h2 id="attention-strip-title">{urgent.length === 1 ? '1 aviso novo' : `${urgent.length} avisos novos`}</h2>
    <button type="button" className="attention-strip-first" onClick={() => onOpen(first)} title={first.detail}>
      <span className="attention-dot" aria-hidden="true" />{first.title}</button>
    <button type="button" className="link-button" onClick={onShowAll}>Ver todas<ChevronRight aria-hidden="true" /></button>
  </section>;
}
