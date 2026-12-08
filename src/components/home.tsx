'use client';

import { useState } from 'react';
import { AlertTriangle, Calculator, CalendarDays, CheckCircle2, PackageCheck, Wallet } from 'lucide-react';
import type { AttentionItem } from '../attention';
import type { Order } from '../data';
import { displayDate, money } from '../format';
import { orderPayment } from '../orders';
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

export function Home({ day, orders, attention, onCalculate, onOpen, onMarkSeen }: {
  day: string; orders: readonly Order[]; attention: readonly AttentionItem[];
  onCalculate: () => void; onOpen: (item: AttentionItem) => void; onMarkSeen?: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState(false);
  const due = orders.filter(order => order.status !== 'delivered' && order.dueDate === day).length;
  const ready = orders.filter(order => order.status === 'ready').length;
  const duePayments = orders.reduce((total, order) => total +
    (order.status === 'delivered' ? orderPayment(order).balance : 0), 0);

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
    <dl className="home-summary" aria-label="Resumo do dia">
      <div className="panel">
        <CalendarDays aria-hidden="true" /><dt>Entregas hoje</dt><dd>{due}</dd>
      </div>
      <div className="panel">
        <PackageCheck aria-hidden="true" /><dt>Prontas para entregar</dt><dd>{ready}</dd>
      </div>
      <div className="panel">
        <Wallet aria-hidden="true" /><dt>A receber após entrega</dt><dd>{money(duePayments)}</dd>
      </div>
    </dl>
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
