'use client';

import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, MessageCircle, Pencil, Plus } from 'lucide-react';
import { findCustomer, orderReadyMessage, whatsappLink } from '../customers';
import type { Data, Order } from '../data';
import { decimal, displayDate, money, today } from '../format';
import { savedOrderProfit } from '../order-profit';
import { printQueue } from '../print-queue';
import { groupOrders, moveOrder, orderDeadline, orderStageNames, orderStages, type OrderStage } from '../orders';
import type { ReadCatalogPhotos } from '../photos';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Tag } from './ui/display';
import { Select } from './ui/form';

const stageOptions = orderStages.map(id => ({ id, name: orderStageNames[id] }));
const cardsPerStage = 12;

export function Orders({ data, busy, save, readPhotos, onNew, onEdit, onProfit }: {
  data: Data; busy: boolean; save: Save; readPhotos: ReadCatalogPhotos; onNew: () => void; onEdit: (order: Order) => void;
  onProfit: (id: string) => void;
}) {
  const [mobileStage, setMobileStage] = useState<OrderStage>('queued');
  const [visible, setVisible] = useState<Partial<Record<OrderStage, number>>>({});
  const [day, setDay] = useState(today);
  const [dragged, setDragged] = useState<Order | null>(null);
  const [dropStage, setDropStage] = useState<OrderStage | null>(null);
  const [photos, setPhotos] = useState<Map<string, string>>(() => new Map());
  const groups = useMemo(() => groupOrders(data.orders), [data.orders]);
  const queue = useMemo(() => printQueue(data, day), [data, day]);
  const catalogIds = useMemo(() => new Set(data.products.map(product => product.id)), [data.products]);
  const stages = orderStages.map(id => ({ id, orders: groups[id].slice(0, visible[id] ?? cardsPerStage) }));
  const photoIds = new Set<string>();
  for (const stage of stages) {
    for (const { productId } of stage.orders) {
      if (productId && catalogIds.has(productId)) photoIds.add(productId);
    }
  }
  const photoKey = JSON.stringify([...photoIds].sort());

  useEffect(() => {
    const interval = window.setInterval(() => setDay(today()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const request = new AbortController();
    const ids = JSON.parse(photoKey) as string[];
    const batches = [];
    for (let start = 0; start < ids.length; start += cardsPerStage) {
      batches.push(readPhotos(ids.slice(start, start + cardsPerStage), request.signal)
        .catch(() => new Map<string, string>()));
    }
    void Promise.all(batches).then(images => {
      if (!request.signal.aborted) setPhotos(new Map(images.flatMap(batch => [...batch])));
    });
    return () => request.abort();
  }, [photoKey, readPhotos]);

  function clearDrag() {
    setDragged(null);
    setDropStage(null);
  }

  function changeStatus(id: string, status: OrderStage) {
    if (busy) return;
    const orders = moveOrder(data.orders, id, status, new Date().toISOString());
    if (orders !== data.orders) void save({ ...data, orders }, `Encomenda movida para ${orderStageNames[status]}.`);
  }

  return <>
    <PageTitle title="Encomendas">
      <Button variant="primary" onClick={onNew} disabled={busy}><Plus aria-hidden="true" /> Nova encomenda</Button>
    </PageTitle>
    {queue.entries.size > 0 && <section className="panel print-queue" aria-label="Fila de impressão">
      <h2>Fila de impressão</h2>
      <p>
        {queue.totalMinutes > 0
          ? <><strong>{formatMinutes(queue.totalMinutes)}</strong> de impressão em aberto · {queue.printers}
            {queue.printers === 1 ? ' impressora' : ' impressoras'} · {decimal(queue.dailyMinutes / 60 / queue.printers)} h por dia.
            {queue.finishOn && <> Conclusão prevista em <strong>{displayDate(queue.finishOn)}</strong>.</>}</>
          : 'Nenhuma encomenda em aberto tem o tempo de impressão informado.'}
      </p>
      {queue.late > 0 && <p className="order-profit-loss">{queue.late === 1 ? '1 encomenda pode' : `${queue.late} encomendas podem`} atrasar
        com a capacidade atual. Ajuste as horas por dia em Configurações ou renegocie o prazo.</p>}
      {queue.unknown > 0 && <p>{queue.unknown === 1 ? '1 encomenda está' : `${queue.unknown} encomendas estão`} sem tempo de impressão.
        Use Conferir lucro para informar.</p>}
    </section>}
    {data.orders.length === 0 ? <section className="panel orders-empty">
      <ClipboardList aria-hidden="true" />
      <p>Crie uma encomenda aqui ou a partir de uma peça do Catálogo.</p>
    </section> : <>
      <div className="orders-mobile-filter">
        <Select label="Etapa do quadro" value={mobileStage} onChange={event => setMobileStage(event.target.value as OrderStage)}
          options={stageOptions.map(({ id, name }) => ({ id, name: `${name} (${groups[id].length})` }))} />
      </div>
      <div className="orders-board" role="group" aria-label="Quadro de encomendas">
        {stages.map(({ id, orders }) => <section key={id} aria-labelledby={`orders-${id}`}
          className={`orders-column orders-${id}${mobileStage !== id ? ' orders-mobile-hidden' : ''}${dropStage === id ? ' orders-drop-target' : ''}`}
          onDragOver={event => {
            if (busy || !dragged || dragged.status === id) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            setDropStage(id);
          }}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropStage(null);
          }}
          onDrop={event => {
            if (!dragged) return;
            event.preventDefault();
            changeStatus(dragged.id, id);
            clearDrag();
          }}>
          <h2 id={`orders-${id}`}>{orderStageNames[id]} <span>{groups[id].length}</span></h2>
          {orders.length === 0 ? <p className="orders-column-empty">Nenhuma encomenda nesta etapa.</p> : orders.map(order => {
            const deadline = orderDeadline(order, day);
            const photo = order.productId && catalogIds.has(order.productId) ? photos.get(order.productId) : undefined;
            const profit = savedOrderProfit(order, data.settings.minimumMargin);
            const forecast = queue.entries.get(order.id);
            const phone = findCustomer(data.customers, order.customer)?.phone;
            return <article key={order.id} className="order-card" aria-label={order.name}
              draggable={!busy} onDragStart={event => {
                if (busy) { event.preventDefault(); return; }
                setDragged(order);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', order.id);
              }} onDragEnd={clearDrag}>
              <div className="order-card-heading">
                {photo && <img src={photo} width={44} height={44} alt="" draggable={false} />}
                <div>
                  <h3>{order.name}</h3>
                  {order.customer && <p>{order.customer}</p>}
                </div>
                <Button size="small" className="order-edit" aria-label={`Editar encomenda de ${order.name}`}
                  title="Editar encomenda" onClick={() => onEdit(order)} disabled={busy}><Pencil aria-hidden="true" /></Button>
              </div>
              <p className="order-total"><strong>{money(order.total)}</strong> <span>· {order.units} un.</span></p>
              {order.dueDate && <p className="order-due">Prazo {displayDate(order.dueDate)}
                {deadline && <span className="order-deadline" data-deadline={deadline}>{deadline === 'late' ? 'Atrasada' : 'Vence hoje'}</span>}
              </p>}
              {forecast?.finishOn && <p className="order-forecast">Previsão {displayDate(forecast.finishOn)}
                {forecast.late && <Tag>Risco de atraso</Tag>}</p>}
              {order.status === 'ready' && <a className="button small order-notify" target="_blank" rel="noopener noreferrer"
                href={whatsappLink(orderReadyMessage(order), phone)}>
                <MessageCircle aria-hidden="true" /> Avisar cliente</a>}
              <Select label="Status" options={stageOptions}
                value={order.status} disabled={busy} onChange={event => changeStatus(order.id, event.target.value as OrderStage)} />
              {profit ? <p className={profit.profit < 0 ? 'order-profit-loss' : 'order-profit-gain'}>
                Lucro estimado <strong>{money(profit.profit)}</strong>
              </p> : order.profitReview && <p className="order-profit-notice">Revise a conferência do lote.</p>}
              <Button size="small" className="order-profit-button" disabled={busy} onClick={() => onProfit(order.id)}>
                Conferir lucro
              </Button>
            </article>;
          })}
          {orders.length < groups[id].length && <Button size="small" onClick={() => {
            setVisible(current => ({ ...current, [id]: (current[id] ?? cardsPerStage) + cardsPerStage }));
          }}>Mostrar mais</Button>}
        </section>)}
      </div>
    </>}
  </>;
}

function formatMinutes(total: number) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours ? `${hours} h${minutes ? ` ${minutes} min` : ''}` : `${minutes} min`;
}
