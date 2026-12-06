'use client';

import { AlertTriangle, ChevronRight } from 'lucide-react';
import type { AttentionItem, AttentionTarget } from '../attention';

/** Short list of the most urgent items, shown on the home screen. */
export function AttentionStrip({ items, onOpen, onShowAll }: {
  items: AttentionItem[]; onOpen: (target: AttentionTarget) => void; onShowAll: () => void;
}) {
  const urgent = items.filter(item => item.severity !== 'low');
  if (!urgent.length) return null;
  return <section className="panel attention attention-strip" aria-labelledby="attention-strip-title">
    <div className="panel-head">
      <h2 id="attention-strip-title"><AlertTriangle aria-hidden="true" />
        {urgent.length === 1 ? '1 pendência hoje' : `${urgent.length} pendências hoje`}</h2>
      <button type="button" className="link-button" onClick={onShowAll}>Ver todas<ChevronRight aria-hidden="true" /></button>
    </div>
    <ul>{urgent.slice(0, 2).map(item => <li key={item.id}>
      <button type="button" className="attention-item" data-severity={item.severity} onClick={() => onOpen(item.target)}>
        <span className="attention-dot" aria-hidden="true" />
        <span className="attention-text"><strong>{item.title}</strong><small>{item.detail}</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
    </li>)}</ul>
  </section>;
}
