'use client';

import { AlertOctagon, Check, Clock, FileText, Link2, MessageCircle, Package, Pencil, Play, User, Wallet } from 'lucide-react';
import type { orderSupplyShortage } from '../attention';
import { findCustomer, whatsappLink } from '../customers';
import type { Data, Order, Proposal } from '../data';
import { decimal, displayDate, money } from '../format';
import { orderMessages } from '../messages';
import { savedOrderProfit } from '../order-profit';
import { estimateOrderSale } from '../order-sync';
import {
  checklistDone, checklistSteps, orderDeadline, orderItems, orderPayment, orderStageNames, orderStages, paymentStatusNames, readyToPrint,
  type OrderStage
} from '../orders';
import type { QueueEntry } from '../print-queue';
import { proposalNumber } from '../proposals';
import { orderFailures, orderRolls } from '../supplies';
import { CatalogDialog } from './catalog-dialog';
import type { Links } from './links';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Select } from './ui/form';

const stageOptions = orderStages.map(id => ({ id, name: orderStageNames[id] }));

/** Everything about one order, opened by tapping its card on the board. */
export function OrderDetails({ order, data, busy, day, forecast, missing, proposal, links, onEdit, onProfit, onPay, onMessage, onFail,
  onStatus, onStep, onClose }: {
  order: Order; data: Data; busy: boolean; day: string; forecast?: QueueEntry; missing?: ReturnType<typeof orderSupplyShortage>; proposal?: Proposal;
  links: Links; onEdit: (order: Order) => void; onProfit: (id: string, piece?: number) => void; onPay: () => void; onMessage: () => void;
  onFail: () => void; onStatus: (status: OrderStage) => void; onStep: (step: typeof checklistSteps[number]['id']) => void; onClose: () => void;
}) {
  const deadline = orderDeadline(order, day);
  const profit = savedOrderProfit(order, data.settings.minimumMargin);
  const phone = findCustomer(data.customers, order.customer)?.phone;
  const inCatalog = Boolean(order.productId && data.products.some(product => product.id === order.productId));
  const payment = orderPayment(order);
  const rolls = orderRolls(order, data.supplies);
  const failures = orderFailures(order);
  const fromStock = orderItems(order).reduce((sum, item) => sum + (item.readyUnits ?? 0), 0);
  const estimate = !profit && order.items ? estimateOrderSale(order, data) : null;

  return <CatalogDialog title={order.name} onClose={onClose}>
    <div className="order-details">
      <div className="order-details-head">
        {order.customer ? <button type="button" className="link-button" onClick={() => links.openCustomer(order.customer!)}>
          <User aria-hidden="true" />{order.customer}</button> : <span className="muted">Sem cliente</span>}
        <Button size="small" disabled={busy} onClick={() => onEdit(order)}><Pencil aria-hidden="true" /> Editar</Button>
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
          disabled={busy} onClick={() => onStep(step.id)}>
          {order.checklist?.[step.id] && <Check aria-hidden="true" />}{step.name}</button>)}
      </div>}
      <Select label="Status" options={stageOptions}
        value={order.status} disabled={busy} onChange={event => onStatus(event.target.value as OrderStage)} />
      {readyToPrint(order) && <Button size="small" variant="primary" disabled={busy} onClick={() => onStatus('queued')}>
        Arquivo pronto · mover para A produzir</Button>}
      {order.status === 'queued' && <Button size="small" variant="primary" disabled={busy} onClick={() => onStatus('printing')}>
        <Play aria-hidden="true" /> Iniciar impressão</Button>}
      {order.status === 'ready' && <a className="button small primary order-notify" target="_blank" rel="noopener noreferrer"
        href={whatsappLink(orderMessages(order, data.settings)[0].text, phone)}>
        <MessageCircle aria-hidden="true" /> Avisar cliente que está pronto</a>}
      <div className="order-actions">
        <Button size="small" disabled={busy} onClick={onPay}>
          <Wallet aria-hidden="true" /> {payment.status === 'paid' ? 'Pagamentos' : 'Receber'}</Button>
        <Button size="small" onClick={onMessage}><MessageCircle aria-hidden="true" /> Mensagens</Button>
        {order.status === 'printing' && <Button size="small" disabled={busy} onClick={onFail}>
          <AlertOctagon aria-hidden="true" /> Falhou</Button>}
      </div>
      {failures.count > 0 && <button type="button" className="link-button order-failures" onClick={onFail}>
        <AlertOctagon aria-hidden="true" />{failures.count === 1 ? '1 falha' : `${failures.count} falhas`} · {decimal(failures.grams)} g · {money(failures.cost)}
      </button>}
      <div className="order-details-profit">
        {profit ? <p className={profit.profit - failures.cost < 0 ? 'order-profit-loss' : 'order-profit-gain'}>
          Lucro estimado <strong>{money(profit.profit - failures.cost)}</strong>
        </p> : estimate ? <p className={order.total - estimate.cost - estimate.fees < 0 ? 'order-profit-loss' : 'order-profit-gain'}>
          {estimate.estimated ? 'Lucro estimado pelas cotações' : 'Lucro conferido'} <strong>{money(order.total - estimate.cost - estimate.fees)}</strong>
        </p> : order.profitReview ? <p className="order-profit-notice">Revise a conferência do lote.</p> : <p className="muted">Lucro ainda não conferido.</p>}
        <Button size="small" className="order-profit-button" disabled={busy} onClick={() => onProfit(order.id)}>Conferir lucro</Button>
      </div>
    </div>
  </CatalogDialog>;
}
