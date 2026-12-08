'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertOctagon, CalendarDays, Check, ClipboardList, Clock, Link2, FileText, MessageCircle, Package, Pencil, Play, Plus, User, Wallet } from 'lucide-react';
import { orderSupplyShortage, supplyShortages } from '../attention';
import { proposalNumber } from '../proposals';
import type { Focus, Links } from './links';
import { findCustomer, whatsappLink } from '../customers';
import type { Data, Order } from '../data';
import { decimal, displayDate, money, today } from '../format';
import { savedOrderProfit } from '../order-profit';
import { estimateOrderSale } from '../order-sync';
import { printQueue } from '../print-queue';
import { orderMessages } from '../messages';
import {
  checklistDone, checklistSteps, groupOrders, moveOrder, orderDeadline, orderPayment, orderStageNames, orderStages, paymentStatusNames,
  orderItems, readyToPrint, toggleChecklist, weekAgenda, type OrderStage
} from '../orders';
import { NO_FILAMENT, orderFailures, orderRolls, rollToChoose } from '../supplies';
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

export function Orders({ data, busy, save, readPhotos, onNew, onEdit, onProfit, focus, links }: {
  data: Data; busy: boolean; save: Save; readPhotos: ReadCatalogPhotos; onNew: () => void; onEdit: (order: Order) => void;
  onProfit: (id: string, piece?: number) => void; focus: Focus; links: Links;
}) {
  const [highlight, setHighlight] = useState<string | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const [mobileStage, setMobileStage] = useState<OrderStage>(() =>
    orderStages.find(stage => stage !== 'delivered' && data.orders.some(order => order.status === stage)) ?? 'file');
  const [paying, setPaying] = useState<string | null>(null);
  const [messaging, setMessaging] = useState<string | null>(null);
  const [failing, setFailing] = useState<string | null>(null);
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

  const nextPrints = groups.queued.filter(order => !shortages.has(order.id)).concat(groups.queued.filter(order => shortages.has(order.id)))
    .slice(0, 5);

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
    {agenda.days.some(entry => entry.orders.length) || agenda.late.length ? <section className="panel week-agenda" aria-labelledby="week-title">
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
            const payment = orderPayment(order);
            const rolls = orderRolls(order, data.supplies);
            const failures = orderFailures(order);
            const fromStock = orderItems(order).reduce((sum, item) => sum + (item.readyUnits ?? 0), 0);
            const estimate = !profit && order.items ? estimateOrderSale(order, data) : null;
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
              <p className="order-total"><strong>{money(order.total)}</strong> <span>· {order.units} un.</span>
                <span className="payment-status" data-status={payment.status}>{paymentStatusNames[payment.status]}
                  {payment.status === 'partial' && ` · falta ${money(payment.balance)}`}</span></p>
              {order.items && <ul className="order-items">{order.items.map(item => <li key={item.id}>
                <span>{item.units}× {item.name}</span><small>{money(item.total)}</small></li>)}</ul>}
              {(order.notes || order.fileLink || rolls.length > 0 || fromStock > 0) && <div className="order-notes">
                {order.notes && <p>{order.notes}</p>}
                {order.fileLink && <a href={order.fileLink} target="_blank" rel="noopener noreferrer" className="link-button">
                  <Link2 aria-hidden="true" />Abrir arquivo</a>}
                {rolls.length > 0 && <small>Filamento: {rolls.map(roll => roll.name).join(' + ')}</small>}
                {fromStock > 0 && <small>{fromStock === 1 ? '1 peça pronta' : `${fromStock} peças prontas`} do estoque</small>}
              </div>}
              {order.dueDate && <p className="order-due">Prazo {displayDate(order.dueDate)}
                {deadline && <span className="order-deadline" data-deadline={deadline}>{deadline === 'late' ? 'Atrasada' : 'Vence hoje'}</span>}
              </p>}
              {missing && <p className="order-forecast"><Tag>Faltam insumos</Tag>
                <small>{missing.map(item => `${item.name}: ${item.missing} ${item.unit}`).join(' · ')}</small></p>}
              {(inCatalog || proposal) && <div className="row record-links">
                {inCatalog && <button type="button" className="link-button" onClick={() => links.openProduct(order.productId!)}>
                  <Package aria-hidden="true" />Ver peça</button>}
                {proposal && <button type="button" className="link-button" onClick={() => links.openProposal(proposal.id)}>
                  <FileText aria-hidden="true" />{proposalNumber(proposal)}</button>}
              </div>}
              {forecast?.finishOn && <p className="order-forecast">{forecast.missing.length ? 'Previsão a partir de' : 'Previsão'} {displayDate(forecast.finishOn)}
                {forecast.late && <Tag>Risco de atraso</Tag>}{forecast.missing.length > 0 && <Tag>Prazo a confirmar</Tag>}</p>}
              {forecast && forecast.missing.length > 0 && <button type="button" className="link-button order-missing-time"
                onClick={() => onProfit(order.id, forecast.missing[0])}>
                <Clock aria-hidden="true" />Informar o tempo de {forecast.missing.map(index => order.items?.[index]?.name).join(', ')}</button>}
              {order.status !== 'delivered' && <div className="order-checklist" role="group" aria-label={`Checklist de ${order.name}`}>
                <small>Checklist {checklistDone(order)}/{checklistSteps.length}</small>
                {checklistSteps.map(step => <button key={step.id} type="button" className="chip" aria-pressed={Boolean(order.checklist?.[step.id])}
                  disabled={busy} onClick={() => toggleStep(order, step.id)}>
                  {order.checklist?.[step.id] && <Check aria-hidden="true" />}{step.name}</button>)}
              </div>}
              {readyToPrint(order) && <Button size="small" variant="primary" disabled={busy} onClick={() => changeStatus(order.id, 'queued')}>
                Arquivo pronto · mover para A produzir</Button>}
              {order.status === 'ready' && <a className="button small primary order-notify" target="_blank" rel="noopener noreferrer"
                href={whatsappLink(orderMessages(order, data.settings)[0].text, phone)}>
                <MessageCircle aria-hidden="true" /> Avisar cliente que está pronto</a>}
              <div className="order-actions">
                <Button size="small" disabled={busy} onClick={() => setPaying(order.id)}>
                  <Wallet aria-hidden="true" /> {payment.status === 'paid' ? 'Pagamentos' : 'Receber'}</Button>
                <Button size="small" onClick={() => setMessaging(order.id)}><MessageCircle aria-hidden="true" /> Mensagens</Button>
                {order.status === 'printing' && <Button size="small" disabled={busy} onClick={() => setFailing(order.id)}>
                  <AlertOctagon aria-hidden="true" /> Falhou</Button>}
              </div>
              {failures.count > 0 && <button type="button" className="link-button order-failures" onClick={() => setFailing(order.id)}>
                <AlertOctagon aria-hidden="true" />{failures.count === 1 ? '1 falha' : `${failures.count} falhas`} · {decimal(failures.grams)} g · {money(failures.cost)}
              </button>}
              <Select label="Status" options={stageOptions}
                value={order.status} disabled={busy} onChange={event => changeStatus(order.id, event.target.value as OrderStage)} />
              {profit ? <p className={profit.profit - failures.cost < 0 ? 'order-profit-loss' : 'order-profit-gain'}>
                Lucro estimado <strong>{money(profit.profit - failures.cost)}</strong>
              </p> : estimate ? <p className={order.total - estimate.cost - estimate.fees < 0 ? 'order-profit-loss' : 'order-profit-gain'}>
                {estimate.estimated ? 'Lucro estimado pelas cotações' : 'Lucro conferido'} <strong>{money(order.total - estimate.cost - estimate.fees)}</strong>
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
