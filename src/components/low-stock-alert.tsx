'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { Supply } from '../data';
import { lowStockAlert } from '../supplies';
import { Button } from './ui/button';

const stockUnits = new Intl.NumberFormat('pt-BR').format;
const storageKey = (userId: string | null) => `buzzycost:low-stock-seen:${userId ?? 'demo'}`;

function readSeen(userId: string | null) {
  try {
    return (sessionStorage.getItem(storageKey(userId)) ?? '').split(',').filter(Boolean);
  } catch {
    return [];
  }
}

/** Warns once per app session about supplies below their minimum; it comes back when another one runs low. */
export function LowStockAlert({ supplies, userId, hidden, onOpen }: {
  supplies: readonly Supply[]; userId: string | null; hidden: boolean; onOpen: () => void;
}) {
  const [seen, setSeen] = useState(() => readSeen(userId));
  const alert = lowStockAlert(supplies, seen);
  const pending = alert ? alert.items.map(({ supply }) => supply.id).join(',') : '';

  function dismiss() {
    if (!alert) return;
    // Keep only what is low now, so an item that is restocked and runs low again warns again.
    const ids = alert.items.map(({ supply }) => supply.id);
    setSeen(ids);
    try {
      sessionStorage.setItem(storageKey(userId), ids.join(','));
    } catch {
      // Without storage the alert simply comes back on the next visit.
    }
  }

  // On the Insumos page the shopping list is already in view: count what is there as seen.
  useEffect(() => {
    if (hidden && pending) dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden, pending]);

  if (!alert || hidden) return null;

  const { items } = alert;
  const shown = items.slice(0, 3);
  return <section className="low-stock-alert" role="alert" aria-labelledby="low-stock-title">
    <AlertTriangle aria-hidden="true" className="low-stock-icon" />
    <div className="low-stock-body">
      <h2 id="low-stock-title">{items.length === 1 ? 'Insumo acabando' : `${items.length} insumos acabando`}</h2>
      <ul>{shown.map(({ supply, quantity, unit }) => <li key={supply.id}>
        <strong>{supply.name}</strong> · {quantity <= 0 ? 'sem estoque' : `${stockUnits(quantity)} ${unit}`}
        {supply.minimum !== undefined && quantity > 0 && <> <span className="nowrap">(mínimo {stockUnits(supply.minimum)} {unit})</span></>}
      </li>)}</ul>
      {items.length > shown.length && <p>e mais {items.length - shown.length}.</p>}
      <div className="row">
        <Button variant="primary" size="small" onClick={() => { dismiss(); onOpen(); }}>Ver lista de compras</Button>
        <Button size="small" onClick={dismiss}>Depois</Button>
      </div>
    </div>
    <button type="button" className="low-stock-close" aria-label="Fechar aviso" onClick={dismiss}><X aria-hidden="true" /></button>
  </section>;
}
