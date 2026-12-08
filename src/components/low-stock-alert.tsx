'use client';

import { AlertTriangle, X } from 'lucide-react';
import type { Supply } from '../data';
import { lowStockAlert } from '../supplies';
import { Button } from './ui/button';

const stockUnits = new Intl.NumberFormat('pt-BR').format;
export function LowStockAlert({ supplies, onDismiss, onOpen }: {
  supplies: readonly Supply[]; onDismiss: () => void; onOpen: () => void;
}) {
  const alert = lowStockAlert(supplies);
  if (!alert) return null;

  const { items } = alert;
  const names = items.slice(0, 3).map(({ supply, quantity, unit }) =>
    `${supply.name} (${quantity <= 0 ? 'sem estoque' : `${stockUnits(quantity)} ${unit}`})`);
  // One line: the full list with quantities is in Insumos.
  return <section className="low-stock-alert" role="alert" aria-labelledby="low-stock-title">
    <AlertTriangle aria-hidden="true" className="low-stock-icon" />
    <p className="low-stock-body">
      <strong id="low-stock-title">{items.length === 1 ? 'Insumo acabando:' : `${items.length} insumos acabando:`}</strong>{' '}
      {names.join(', ')}{items.length > names.length && ` e mais ${items.length - names.length}`}
    </p>
    <Button size="small" onClick={onOpen}>Ver lista de compras</Button>
    <button type="button" className="low-stock-close" aria-label="Marcar aviso de estoque como visto"
      title="Marcar como visto" onClick={onDismiss}>
      <X aria-hidden="true" /></button>
  </section>;
}
