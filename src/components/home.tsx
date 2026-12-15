'use client';

import { useState } from 'react';
import { AlertTriangle, Calculator, CalendarDays, CheckCircle2, ChevronRight, Clock, PackageCheck, Spool, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AttentionItem } from '../attention';
import type { Order, Supply } from '../data';
import { displayDate, money } from '../format';
import { orderDeadline, orderPayment } from '../orders';
import { isFilament, lowStockAlert } from '../supplies';
import { Button } from './ui/button';
import { PageTitle } from './ui/display';

const categories = [
  { id: 'orders', name: 'Encomendas' },
  { id: 'supplies', name: 'Insumos' },
  { id: 'proposals', name: 'Orçamentos' },
  { id: 'other', name: 'Outros' }
] as const;

type Filter = 'all' | typeof categories[number]['id'];
const previewSize = 4;

function categoryOf({ page }: AttentionItem): Exclude<Filter, 'all'> {
  if (page === 'orders' || page === 'supplies' || page === 'proposals') return page;
  return 'other';
}

const grams = new Intl.NumberFormat('pt-BR').format;
const names = (list: readonly string[], shown = 2) =>
  list.slice(0, shown).join(', ') + (list.length > shown ? ` e mais ${list.length - shown}` : '');

export function Home({ day, orders, supplies, attention, printerLive, onCalculate, onOpen, onOpenOrder, onOpenPage, onMarkSeen }: {
  day: string; orders: readonly Order[]; supplies: readonly Supply[]; attention: readonly AttentionItem[]; printerLive?: ReactNode;
  onCalculate: () => void; onOpen: (item: AttentionItem) => void; onOpenOrder: (id: string) => void;
  onOpenPage: (page: 'orders' | 'supplies') => void; onMarkSeen?: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState(false);
  const byDue = (a: Order, b: Order) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
  const late = orders.filter(order => orderDeadline(order, day) === 'late').sort(byDue);
  const dueToday = orders.filter(order => orderDeadline(order, day) === 'today');
  const ready = orders.filter(order => order.status === 'ready');
  const unpaid = orders.filter(order => order.status === 'delivered' && orderPayment(order).balance > 0);
  const duePayments = unpaid.reduce((total, order) => total + orderPayment(order).balance, 0);
  // Emptiest first: what stops a print soonest.
  const low = (lowStockAlert(supplies)?.items ?? []).slice().sort((a, b) => a.quantity - b.quantity);
  const lowFilament = low.filter(({ supply }) => isFilament(supply));
  const lowOther = low.length - lowFilament.length;
  const openOrders = (list: readonly Order[]) => list.length === 1 ? onOpenOrder(list[0].id) : onOpenPage('orders');

  const options = categories.map(category => ({ ...category, count: attention.filter(item => categoryOf(item) === category.id).length }))
    .filter(category => category.count > 0);
  const active = options.some(option => option.id === filter) ? filter : 'all';
  const filtered = active === 'all' ? attention : attention.filter(item => categoryOf(item) === active);
  const visible = expanded && active === filter ? filtered : filtered.slice(0, previewSize);

  function changeFilter(value: Filter) {
    setFilter(value);
    setExpanded(false);
  }

  return <>
    <PageTitle title="Início" description={displayDate(day)}>
      <Button variant="primary" onClick={onCalculate}><Calculator aria-hidden="true" /> Abrir calculadora</Button>
    </PageTitle>
    {printerLive}
    <section className="home-now" aria-label="Agora">
      <NowCard icon={<Clock />} label="Atrasadas" value={late.length} tone={late.length ? 'danger' : 'calm'}
        detail={late.length ? names(late.map(order => order.name)) : 'Nenhuma encomenda atrasada'}
        onClick={late.length ? () => openOrders(late) : undefined} />
      <NowCard icon={<Spool />} label="Filamento acabando" value={lowFilament.length} tone={lowFilament.length ? 'warning' : 'calm'}
        detail={lowFilament.length
          ? names(lowFilament.map(({ supply, quantity }) => `${supply.name} (${quantity <= 0 ? 'sem estoque' : `${grams(quantity)} g`})`), 3)
          : lowOther ? `Filamentos em dia · ${lowOther} ${lowOther === 1 ? 'outro insumo acabando' : 'outros insumos acabando'}`
          : 'Todos os filamentos acima do mínimo'}
        note={lowFilament.length && lowOther ? `Também ${lowOther === 1 ? '1 outro insumo acabando' : `${lowOther} outros insumos acabando`}` : undefined}
        onClick={low.length ? () => onOpenPage('supplies') : undefined} action="Ver lista de compras" />
      <NowCard icon={<CalendarDays />} label="Entregas hoje" value={dueToday.length} tone={dueToday.length ? 'warning' : 'calm'}
        detail={dueToday.length ? names(dueToday.map(order => order.name)) : 'Nada vence hoje'}
        onClick={dueToday.length ? () => openOrders(dueToday) : undefined} />
      <NowCard icon={<PackageCheck />} label="Prontas para entregar" value={ready.length} tone="calm"
        detail={ready.length ? names(ready.map(order => order.name)) : 'Nenhuma pronta agora'}
        onClick={ready.length ? () => openOrders(ready) : undefined} />
      <NowCard icon={<Wallet />} label="A receber de entregues" value={money(duePayments)} tone="calm"
        detail={unpaid.length ? names(unpaid.map(order => order.customer ?? order.name)) : 'Tudo recebido'}
        onClick={unpaid.length ? () => openOrders(unpaid) : undefined} />
    </section>
    {attention.length > 0 ? <section className="panel attention home-priorities" aria-labelledby="home-priorities-title">
      <div className="panel-head">
        <h2 id="home-priorities-title"><AlertTriangle aria-hidden="true" /> Prioridades</h2>
        {onMarkSeen && <Button size="small" onClick={onMarkSeen}>Marcar todos como vistos</Button>}
      </div>
      {options.length > 1 && <div className="home-priority-filters" role="group" aria-label="Filtro de prioridades">
        <Button size="small" aria-pressed={active === 'all'} onClick={() => changeFilter('all')}>Todas</Button>
        {options.map(option => <Button key={option.id} size="small" aria-pressed={active === option.id}
          onClick={() => changeFilter(option.id)}>{option.name} <span>{option.count}</span></Button>)}
      </div>}
      <ul>{visible.map(item => <li key={item.id}>
        <button className="attention-item" type="button" data-severity={item.severity} onClick={() => onOpen(item)}>
          <span className="attention-dot" aria-hidden="true" />
          <span className="attention-text"><strong>{item.title}</strong><small>{item.detail}</small></span>
          <span className="attention-action">{item.action}</span>
        </button>
      </li>)}</ul>
      {filtered.length > previewSize && <Button size="small" aria-expanded={visible.length === filtered.length} onClick={() => {
        setFilter(active);
        setExpanded(visible.length < filtered.length);
      }}>{visible.length < filtered.length ? `Ver mais (${filtered.length - visible.length})` : 'Mostrar menos'}</Button>}
    </section> : <section className="panel attention-clear" aria-label="Prioridades">
      <CheckCircle2 aria-hidden="true" /><p><strong>Tudo em dia.</strong> Nenhuma pendência para revisar.</p>
    </section>}
  </>;
}

/** One figure of "Agora": tapping it goes where that figure can be acted on. */
function NowCard({ icon, label, value, detail, note, tone, onClick, action }: {
  icon: ReactNode; label: string; value: number | string; detail: string; note?: string; tone: 'danger' | 'warning' | 'calm';
  onClick?: () => void; action?: string;
}) {
  const body = <>
    <span className="home-now-icon" aria-hidden="true">{icon}</span>
    <span className="home-now-label">{label}</span>
    <strong className="home-now-value">{value}</strong>
    <small className="home-now-detail">{detail}</small>
    {note && <small className="home-now-note">{note}</small>}
    {onClick && <ChevronRight className="home-now-go" aria-hidden="true" />}
  </>;
  return onClick
    ? <button type="button" className="panel home-now-card" data-tone={tone} onClick={onClick}
      aria-label={`${label}: ${value}. ${detail}.${note ? ` ${note}.` : ''} ${action ?? 'Abrir'}`}>{body}</button>
    : <div className="panel home-now-card" data-tone={tone}>{body}</div>;
}
