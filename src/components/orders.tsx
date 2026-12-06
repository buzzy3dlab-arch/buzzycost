'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, FileText, MessageCircle, Package, Pencil, Plus, User } from 'lucide-react';
import { orderSupplyShortage, supplyShortages } from '../attention';
import { proposalNumber } from '../proposals';
import type { Focus, Links } from './links';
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

export function Orders({ data, busy, save, readPhotos, onNew, onEdit, onProfit, focus, links }: {
  data: Data; busy: boolean; save: Save; readPhotos: ReadCatalogPhotos; onNew: () => void; onEdit: (order: Order) => void;
  onProfit: (id: string) => void; focus: Focus; links: Links;
}) {
  const [highlight, setHighlight] = useState<string | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const [mobileStage, setMobileStage] = useState<OrderStage>('queued');
  const [visible, setVisible] = useState<Partial<Record<OrderStage, number>>>({});
  const [day, setDay] = useState(today);
  const [dragged, setDragged] = useState<Order | null>(null);
  const [dropStage, setDropStage] = useState<OrderStage | null>(null);
  const [photos, setPhotos] = useState<Map<string, string>>(() => new Map());
  const groups = useMemo(() => groupOrders(data.orders), [data.orders]);
  const queue = useMemo(() => printQueue(data, day), [data, day]);
  const shortages = useMemo(() => supplyShortages(data), [data]);
  const proposalsByOrder = useMemo(() => new Map(data.proposals.flatMap(item => item.orderId ? [[item.orderId, item]] : [])),
    [data.proposals]);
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
    const order = focus && data.orders.find(item => item.id === focus.id);
    if (!order) return;
    const position = groups[order.status].findIndex(item => item.id === order.id);
    setMobileStage(order.status);
    setVisible(current => ({ ...current, [order.status]: Math.max(current[order.status] ?? cardsPerStage, position + 1) }));
    setHighlight(order.id);
    const frame = requestAnimationFrame(() => board.current?.querySelector(`[data-order="${CSS.escape(order.id)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    const timer = window.setTimeout(() => setHighlight(null), 2500);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); };
    // Run only when a new shortcut points here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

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
    const order = data.orders.find(item => item.id === id);
    if (order?.status === 'queued' && status !== 'queued') {
      const missing = orderSupplyShortage(order, data);
      if (missing.length && !window.confirm(`Faltam insumos para esta encomenda: ${missing.map(item =>
        `${item.name} (${item.missing} un.)`).join(', ')}. O estoque ficará negativo até você registrar a compra. Continuar?`)) return;
    }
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
      <div className="orders-board" role="group" aria-label="Quadro de encomendas" ref={board}>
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
            const missing = shortages.get(order.id);
            const proposal = proposalsByOrder.get(order.id);
            const inCatalog = order.productId && catalogIds.has(order.productId);
            return <article key={order.id} data-order={order.id}
              className={highlight === order.id ? 'order-card order-card-focus' : 'order-card'} aria-label={order.name}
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
                  {order.customer && <button type="button" className="link-button" onClick={() => links.openCustomer(order.customer!)}>
                    <User aria-hidden="true" />{order.customer}</button>}
                </div>
                <Button size="small" className="order-edit" aria-label={`Editar encomenda de ${order.name}`}
                  title="Editar encomenda" onClick={() => onEdit(order)} disabled={busy}><Pencil aria-hidden="true" /></Button>
              </div>
              <p className="order-total"><strong>{money(order.total)}</strong> <span>· {order.units} un.</span></p>
              {order.dueDate && <p className="order-due">Prazo {displayDate(order.dueDate)}
                {deadline && <span className="order-deadline" data-deadline={deadline}>{deadline === 'late' ? 'Atrasada' : 'Vence hoje'}</span>}
              </p>}
              {missing && <p className="order-forecast"><Tag>Faltam insumos</Tag>
                <small>{missing.map(item => `${item.name}: ${item.missing} un.`).join(' · ')}</small></p>}
              {(inCatalog || proposal) && <div className="row record-links">
                {inCatalog && <button type="button" className="link-button" onClick={() => links.openProduct(order.productId!)}>
                  <Package aria-hidden="true" />Peça</button>}
                {proposal && <button type="button" className="link-button" onClick={() => links.openProposal(proposal.id)}>
                  <FileText aria-hidden="true" />{proposalNumber(proposal)}</button>}
              </div>}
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
