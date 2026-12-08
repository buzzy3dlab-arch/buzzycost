'use client';

import { AlertTriangle, ChevronRight } from 'lucide-react';
import type { AttentionItem, AttentionTarget } from '../attention';

/** Short list of the most urgent items, shown on the home screen. */
export function AttentionStrip({ items, onOpen, onShowAll }: {
  items: AttentionItem[]; onOpen: (target: AttentionTarget) => void; onShowAll: () => void;
}) {
  const urgent = items.filter(item => item.severity !== 'low');
  if (!urgent.length) return null;
  const [first] = urgent;
  // One line above the calculator: the most urgent item opens directly, the rest is in Vendas.
  return <section className="attention-strip" aria-labelledby="attention-strip-title" data-severity={first.severity}>
    <AlertTriangle aria-hidden="true" />
    <h2 id="attention-strip-title">{urgent.length === 1 ? '1 pendência' : `${urgent.length} pendências`}</h2>
    <button type="button" className="attention-strip-first" onClick={() => onOpen(first.target)} title={first.detail}>
      <span className="attention-dot" aria-hidden="true" />{first.title}</button>
    <button type="button" className="link-button" onClick={onShowAll}>Ver todas<ChevronRight aria-hidden="true" /></button>
  </section>;
}
