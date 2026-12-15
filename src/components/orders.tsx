'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronRight, ClipboardList, MessageCircle, PackageCheck, Play, Plus, Wallet } from 'lucide-react';
import { orderSupplyShortage, supplyShortages } from '../attention';
import type { Focus, Links } from './links';
import { findCustomer, whatsappLink } from '../customers';
import type { Data, Order } from '../data';
import { decimal, displayDate, money, today } from '../format';
import { printQueue } from '../print-queue';
import { orderMessages } from '../messages';
import {
  checklistDone, checklistSteps, groupOrders, moveOrder, orderDeadline, orderPayment, orderStageNames, orderStages, paymentStatusNames,
  readyToPrint, toggleChecklist, weekAgenda, type OrderStage
} from '../orders';
import { NO_FILAMENT, orderFailures, rollToChoose } from '../supplies';
import { OrderDetails } from './order-details';
import { FailureDialog } from './order-failures';
import { RollPicker } from './filaments';
import { MessagesDialog } from './order-messages';
import { PaymentDialog } from './order-payments';
import type { ReadCatalogPhotos } from '../photos';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Tag } from './ui/display';
import { Select } from './ui/form';

const stageOptions = orderStages.map(id => ({ id, name: orderStageNames[id] }));
const cardsPerStage = 12;
/** The board is the daily tool; the queue and the week stay one tap away instead of pushing it down the page. */
type OrdersView = 'board' | 'queue' | 'week';

export function Orders({ data, busy, save, readPhotos, onNew, onEdit, onProfit, focus, links, printerLive }: {
  data: Data; busy: boolean; save: Save; readPhotos: ReadCatalogPhotos; onNew: () => void; onEdit: (order: Order) => void;
  onProfit: (id: string, piece?: number) => void; focus: Focus; links: Links; printerLive?: ReactNode;
}) {
  const [highlight, setHighlight] = useState<string | null>(null);
  const [view, setView] = useState<OrdersView>('board');
  const board = useRef<HTMLDivElement>(null);
  const [mobileStage, setMobileStage] = useState<OrderStage>(() =>
    orderStages.find(stage => stage !== 'delivered' && data.orders.some(order => order.status === stage)) ?? 'file');
  const [paying, setPaying] = useState<string | null>(null);
  const [messaging, setMessaging] = useState<string | null>(null);
  const [failing, setFailing] = useState<string | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const detailsOrder = data.orders.find(order => order.id === details);
  const failingOrder = data.orders.find(order => order.id === failing);
  const payingOrder = data.orders.find(order => order.id === paying);
  const messagingOrder = data.orders.find(order => order.id === messaging);
  const [visible, setVisible] = useState<Partial<Record<OrderStage, number>>>({});
  const [day, setDay] = useState(today);
  const [dragged, setDragged] = useState<Order | null>(null);
  const [dropStage, setDropStage] = useState<OrderStage | null>(null);
  const [rollPick, setRollPick] = useState<{ id: string; status: OrderStage; type: string; grams: number } | null>(null);
  const pickingOrder = rollPick && data.orders.find(order => order.id === rollPick.id);
  const [photos, setPhotos] = useState<Map<string, string>>(() => new Map());
  const groups = useMemo(() => groupOrders(data.orders), [data.orders]);
  const queue = useMemo(() => printQueue(data, day), [data, day]);
  const agenda = useMemo(() => weekAgenda(data.orders, day), [data.orders, day]);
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
    setView('board');
    setVisible(current => ({ ...current, [order.status]: Math.max(current[order.status] ?? cardsPerStage, position + 1) }));
    setHighlight(order.id);
    if (focus.details !== false) setDetails(order.id);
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

  /** `roll` is the roll picked for the print (or NO_FILAMENT); undefined asks when needed. */
  function changeStatus(id: string, status: OrderStage, roll?: string) {
    if (busy) return;
    const current = data.orders.find(item => item.id === id);
    if (!current) return;
    const waiting = (stage: OrderStage) => stage === 'file' || stage === 'queued';
    if (waiting(current.status) && !waiting(status) && roll === undefined) {
      const choose = rollToChoose(current, data.supplies);
      if (choose) return setRollPick({ id, status, ...choose });
    }
    const order = roll ? { ...current, filamentId: roll } : current;
    if (waiting(order.status) && !waiting(status)) {
      const missing = orderSupplyShortage(order, data);
      if (missing.length && !window.confirm(`Faltam insumos para esta encomenda: ${missing.map(item =>
        `${item.name} (${item.missing} ${item.unit})`).join(', ')}. O estoque ficará negativo até você registrar a compra. Continuar?`)) return;
    }
    const { balance } = orderPayment(order);
    if (status === 'delivered' && balance > 0 && !window.confirm(`Ainda falta receber ${money(balance)} desta encomenda. ` +
      'Marcar como entregue mesmo assim? Ela continuará nas pendências como A receber.')) return;
    const orders = moveOrder(order === current ? data.orders : data.orders.map(item => item.id === id ? order : item),
      id, status, new Date().toISOString());
    if (orders !== data.orders) void save({ ...data, orders }, `Encomenda movida para ${orderStageNames[status]}.`);
  }

  function toggleStep(order: Order, step: typeof checklistSteps[number]['id']) {
    if (busy) return;
    const next = toggleChecklist(order, step, new Date().toISOString());
    void save({ ...data, orders: data.orders.map(item => item.id === order.id ? next : item) }, 'Checklist atualizado.');
  }

  const hasAgenda = agenda.days.some(entry => entry.orders.length > 0) || agenda.late.length > 0;
  const hasPlanning = queue.entries.size > 0 || hasAgenda;
  const nextPrints = groups.queued.filter(order => !shortages.has(order.id)).concat(groups.queued.filter(order => shortages.has(order.id)))
    .slice(0, 5);

  return <>
    <PageTitle title="Encomendas">
      <Button variant="primary" onClick={onNew} disabled={busy}><Plus aria-hidden="true" /> Nova encomenda</Button>
    </PageTitle>
    {printerLive}
    {hasPlanning && <div className="orders-views" role="group" aria-label="O que mostrar">
      <Button variant={view === 'board' ? 'primary' : 'secondary'} aria-pressed={view === 'board'} onClick={() => setView('board')}>
        <ClipboardList aria-hidden="true" /> Quadro</Button>
      {queue.entries.size > 0 && <Button variant={view === 'queue' ? 'primary' : 'secondary'} aria-pressed={view === 'queue'}
        onClick={() => setView('queue')}><Play aria-hidden="true" /> Fila{queue.late > 0 && <span className="orders-view-alert">{queue.late}</span>}</Button>}
      {hasAgenda && <Button variant={view === 'week' ? 'primary' : 'secondary'} aria-pressed={view === 'week'}
        onClick={() => setView('week')}><CalendarDays aria-hidden="true" /> Semana{agenda.late.length > 0 &&
          <span className="orders-view-alert">{agenda.late.length}</span>}</Button>}
    </div>}
    {hasPlanning && view === 'board' && <p className="orders-summary">{queue.totalMinutes > 0 && <>
      <strong>{formatMinutes(queue.totalMinutes)}</strong> de impressão na fila{queue.finishOn && <> · termina em {displayDate(queue.finishOn).slice(0, 5)}</>}</>}
      {queue.totalMinutes > 0 && (agenda.late.length > 0 || queue.late > 0) && ' · '}
      {agenda.late.length > 0 && <span className="orders-summary-alert">{agenda.late.length === 1 ? '1 atrasada' : `${agenda.late.length} atrasadas`}</span>}
      {agenda.late.length > 0 && queue.late > 0 && ' · '}
      {queue.late > 0 && <span className="orders-summary-alert">{queue.late} com risco de atraso</span>}</p>}
    {view === 'queue' && queue.entries.size > 0 && <section className="panel print-queue" aria-label="Fila de impressão">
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
      {queue.partial > 0 && <p className="order-profit-notice">{queue.partial === 1 ? '1 encomenda tem' : `${queue.partial} encomendas têm`} peça
        sem tempo de impressão: a previsão não conta essa peça e fica a confirmar.</p>}
      {(groups.printing.length > 0 || nextPrints.length > 0) && <div className="next-prints">
        {groups.printing.length > 0 && <p className="next-prints-now"><Play aria-hidden="true" />
          Imprimindo agora: <strong>{groups.printing.map(order => order.name).join(', ')}</strong></p>}
        {nextPrints.length > 0 && <>
          <h3>Próximas impressões</h3>
          <ol>{nextPrints.map(order => {
            const entry = queue.entries.get(order.id);
            const deadline = orderDeadline(order, day);
            return <li key={order.id}>
              <button type="button" className="link-button next-print-name" onClick={() => links.openOrder(order.id)}>
                <strong>{order.name}</strong></button>
              {order.notes && <small className="next-print-notes">{order.notes}</small>}
              <small>{order.units} un.{entry?.minutes ? ` · ${formatMinutes(entry.minutes)}${entry.missing.length ? ' + peça sem tempo' : ''}` : ' · sem tempo'}
                {order.dueDate ? ` · prazo ${displayDate(order.dueDate)}` : ''}{order.customer ? ` · ${order.customer}` : ''}</small>
              <span className="next-print-tags">
                {deadline && <span className="order-deadline" data-deadline={deadline}>{deadline === 'late' ? 'Atrasada' : 'Vence hoje'}</span>}
                {entry?.late && <Tag>Risco de atraso</Tag>}
                {entry?.missing.length ? <Tag>Prazo a confirmar</Tag> : null}
                {shortages.has(order.id) && <Tag>Faltam insumos</Tag>}
              </span>
              <Button size="small" variant="primary" disabled={busy} onClick={() => changeStatus(order.id, 'printing')}>
                <Play aria-hidden="true" /> Iniciar impressão</Button>
            </li>;
          })}</ol>
        </>}
        {groups.file.length > 0 && <p>{groups.file.length === 1 ? '1 encomenda aguarda' : `${groups.file.length} encomendas aguardam`} o arquivo
          {groups.file.some(readyToPrint) ? ' (algumas já fatiadas: mova para A produzir)' : ''}.</p>}
      </div>}
    </section>}
    {view === 'week' && hasAgenda ? <section className="panel week-agenda" aria-labelledby="week-title">
      <h2 id="week-title"><CalendarDays aria-hidden="true" /> Entregas da semana</h2>
      <div className="week-days">
        {agenda.late.length > 0 && <div className="week-day" data-late="true">
          <strong>Atrasadas</strong><span className="week-count">{agenda.late.length}</span>
          {agenda.late.map(order => <button key={order.id} type="button" className="link-button" onClick={() => links.openOrder(order.id)}>
            {order.name}</button>)}
        </div>}
        {agenda.days.map(entry => <div key={entry.date} className="week-day" data-empty={!entry.orders.length}>
          <strong>{entry.label}</strong><small>{displayDate(entry.date).slice(0, 5)}</small>
          {entry.orders.length > 0 && <span className="week-count">{entry.orders.length}</span>}
          {entry.orders.map(order => <button key={order.id} type="button" className="link-button" onClick={() => links.openOrder(order.id)}>
            {order.name}{order.customer ? ` · ${order.customer}` : ''}</button>)}
        </div>)}
      </div>
      {agenda.later > 0 && <p>{agenda.later === 1 ? '1 entrega depois' : `${agenda.later} entregas depois`} desta semana.</p>}
    </section> : null}
    {view !== 'board' ? null : data.orders.length === 0 ? <section className="panel orders-empty">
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
            const forecast = queue.entries.get(order.id);
            const payment = orderPayment(order);
            const phone = order.status === 'ready' ? findCustomer(data.customers, order.customer)?.phone : undefined;
            const failures = orderFailures(order).count;
            const pieces = order.items?.length ?? 0;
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
                  <h3><button type="button" className="order-open" onClick={() => setDetails(order.id)}
                    aria-label={`Ver detalhes de ${order.name}`}>{order.name}</button></h3>
                  {(order.customer || pieces > 1) && <small className="order-card-sub">
                    {[order.customer, pieces > 1 ? `${pieces} peças` : ''].filter(Boolean).join(' · ')}</small>}
                </div>
                <ChevronRight className="order-open-icon" aria-hidden="true" />
              </div>
              <p className="order-total"><strong>{money(order.total)}</strong> <span>· {order.units} un.</span>
                <span className="payment-status" data-status={payment.status}>{paymentStatusNames[payment.status]}
                  {payment.status === 'partial' && ` · falta ${money(payment.balance)}`}</span></p>
              {(order.dueDate || shortages.has(order.id) || forecast?.late || forecast?.missing.length || failures > 0
                || (order.status !== 'delivered' && checklistDone(order) > 0)) && <p className="order-card-tags">
                {order.dueDate && <span className="order-card-due">Prazo {displayDate(order.dueDate).slice(0, 5)}</span>}
                {deadline && <span className="order-deadline" data-deadline={deadline}>{deadline === 'late' ? 'Atrasada' : 'Vence hoje'}</span>}
                {shortages.has(order.id) && <Tag>Faltam insumos</Tag>}
                {forecast?.late && <Tag>Risco de atraso</Tag>}
                {forecast && forecast.missing.length > 0 && <Tag>Prazo a confirmar</Tag>}
                {failures > 0 && <Tag>{failures === 1 ? '1 falha' : `${failures} falhas`}</Tag>}
                {order.status !== 'delivered' && checklistDone(order) > 0 && <Tag neutral>Checklist {checklistDone(order)}/{checklistSteps.length}</Tag>}
              </p>}
              {readyToPrint(order) && <Button size="small" variant="primary" className="order-card-action" disabled={busy}
                onClick={() => changeStatus(order.id, 'queued')}>Arquivo pronto · mover para A produzir</Button>}
              {order.status === 'queued' && <Button size="small" variant="primary" className="order-card-action" disabled={busy}
                onClick={() => changeStatus(order.id, 'printing')}><Play aria-hidden="true" /> Iniciar impressão</Button>}
              {order.status === 'printing' && <Button size="small" variant="primary" className="order-card-action" disabled={busy}
                onClick={() => changeStatus(order.id, 'ready')}><PackageCheck aria-hidden="true" /> Impressão pronta</Button>}
              {order.status === 'ready' && <a className="button small primary order-notify order-card-action" target="_blank" rel="noopener noreferrer"
                href={whatsappLink(orderMessages(order, data.settings)[0].text, phone)}>
                <MessageCircle aria-hidden="true" /> Avisar cliente que está pronto</a>}
              {order.status === 'ready' && <Button size="small" className="order-card-action" disabled={busy}
                onClick={() => changeStatus(order.id, 'delivered')}><Check aria-hidden="true" /> Marcar como entregue</Button>}
              {order.status === 'delivered' && payment.balance > 0 && <Button size="small" variant="primary" className="order-card-action"
                disabled={busy} onClick={() => setPaying(order.id)}><Wallet aria-hidden="true" /> Receber {money(payment.balance)}</Button>}
            </article>;
          })}
          {orders.length < groups[id].length && <Button size="small" onClick={() => {
            setVisible(current => ({ ...current, [id]: (current[id] ?? cardsPerStage) + cardsPerStage }));
          }}>Mostrar mais</Button>}
        </section>)}
      </div>
    </>}
    {detailsOrder && <OrderDetails key={detailsOrder.id} order={detailsOrder} data={data} busy={busy} day={day}
      forecast={queue.entries.get(detailsOrder.id)} missing={shortages.get(detailsOrder.id)}
      proposal={proposalsByOrder.get(detailsOrder.id)} links={links} onEdit={onEdit} onProfit={onProfit}
      onPay={() => setPaying(detailsOrder.id)} onMessage={() => setMessaging(detailsOrder.id)} onFail={() => setFailing(detailsOrder.id)}
      onStatus={status => changeStatus(detailsOrder.id, status)} onStep={step => toggleStep(detailsOrder, step)}
      onClose={() => setDetails(null)} />}
    {rollPick && pickingOrder && <RollPicker title={`Qual filamento? · ${pickingOrder.name}`} type={rollPick.type}
      grams={rollPick.grams} supplies={data.supplies} onClose={() => setRollPick(null)}
      onPick={roll => { setRollPick(null); changeStatus(rollPick.id, rollPick.status, roll ?? NO_FILAMENT); }} />}
    {payingOrder && <PaymentDialog key={payingOrder.id} order={payingOrder} data={data} busy={busy} save={save} onClose={() => setPaying(null)} />}
    {failingOrder && <FailureDialog key={failingOrder.id} order={failingOrder} data={data} busy={busy} save={save}
      onClose={() => setFailing(null)} />}
    {messagingOrder && <MessagesDialog key={messagingOrder.id} order={messagingOrder} data={data} onClose={() => setMessaging(null)} />}
  </>;
}

function formatMinutes(total: number) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours ? `${hours} h${minutes ? ` ${minutes} min` : ''}` : `${minutes} min`;
}
