'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Data, Order } from '../data';
import { displayDate, money, today } from '../format';
import { depositAmount } from '../messages';
import { DEFAULT_DEPOSIT_PERCENT, addPayment, orderPayment, paymentMethodNames, paymentMethods, paymentStatusNames, removePayment, type PaymentMethod } from '../orders';
import type { Save, Undoable } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { Field, Select, Submit, submitData } from './ui/form';

export function PaymentDialog({ order, data, busy, save, onClose }: {
  order: Order; data: Data; busy: boolean; save: Save; onClose: () => void;
}) {
  const { paid, balance, status } = orderPayment(order);
  const percent = data.settings.depositPercent ?? DEFAULT_DEPOSIT_PERCENT;
  const deposit = Math.min(balance, depositAmount(order.total, percent));
  const [amount, setAmount] = useState(balance > 0 ? String(paid > 0 ? balance : deposit || balance) : '');
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [error, setError] = useState('');

  async function update(next: Order, message: string, options?: Undoable) {
    if (busy) return false;
    if (!data.orders.some(item => item.id === order.id)) {
      setError('Esta encomenda saiu do quadro.');
      return false;
    }
    const ok = await save({ ...data, orders: data.orders.map(item => item.id === order.id ? next : item) }, message, undefined, options);
    if (!ok) setError('Não foi possível salvar. Tente novamente.');
    return ok;
  }

  return <CatalogDialog title={`Pagamento · ${order.name}`} onClose={onClose}>
    <dl>
      <div><dt>Valor combinado</dt><dd>{money(order.total)}</dd></div>
      <div><dt>Recebido</dt><dd>{money(paid)}</dd></div>
      <div><dt>Falta receber</dt><dd><strong>{money(balance)}</strong></dd></div>
      <div><dt>Situação</dt><dd>{paymentStatusNames[status]}</dd></div>
    </dl>
    {(order.payments ?? []).length > 0 && <ul className="record-list payment-list">
      {(order.payments ?? []).map(payment => <li key={payment.id}>
        <span><strong>{money(payment.amount)}</strong>
          <small>{displayDate(payment.date)} · {paymentMethodNames[payment.method]}{payment.note ? ` · ${payment.note}` : ''}</small></span>
        <Button size="small" disabled={busy} aria-label={`Excluir pagamento de ${money(payment.amount)}`} onClick={() => {
          void update(removePayment(order, payment.id, new Date().toISOString()), `Pagamento de ${money(payment.amount)} excluído.`,
            { undoable: true });
        }}><Trash2 aria-hidden="true" /></Button>
      </li>)}
    </ul>}
    {balance > 0 ? <form onSubmit={submitData(async values => {
      const value = Math.round(Number(values.get('amount')) * 100) / 100;
      if (!(value > 0)) return setError('Informe o valor recebido.');
      if (value > balance + 0.001) return setError(`O valor passa do que falta receber (${money(balance)}).`);
      const note = String(values.get('note') ?? '').trim();
      const next = addPayment(order, {
        id: crypto.randomUUID(), date: String(values.get('date')) || today(), amount: value, method, note: note || undefined
      }, new Date().toISOString());
      setError('');
      if (await update(next, value >= balance ? 'Pagamento registrado. Encomenda quitada.' : 'Pagamento registrado.')) onClose();
    })}>
      <div className="row payment-shortcuts">
        {paid <= 0 && deposit > 0 && deposit < balance && <Button size="small" onClick={() => setAmount(deposit.toFixed(2))}>
          Sinal {percent}% · {money(deposit)}</Button>}
        <Button size="small" onClick={() => setAmount(balance.toFixed(2))}>{paid > 0 ? 'Restante' : 'Valor total'} · {money(balance)}</Button>
      </div>
      <div className="fields">
        <Field label="Valor recebido (R$)" name="amount" type="number" inputMode="decimal" min={0.01} max={balance} step={0.01} required
          value={amount} onChange={event => setAmount(event.target.value)} />
        <Select label="Forma de pagamento" name="method" value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}
          options={paymentMethods.map(item => ({ id: item.id, name: item.name }))} />
      </div>
      <div className="fields">
        <Field label="Data" name="date" type="date" defaultValue={today()} max="9999-12-31" required />
        <Field label="Observação (opcional)" name="note" maxLength={160} placeholder="Ex.: sinal" />
      </div>
      {error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Registrar pagamento</Submit>
    </form> : <>
      <p className="order-profit-gain">Encomenda quitada.</p>
      {error && <p className="status error" role="alert">{error}</p>}
    </>}
  </CatalogDialog>;
}
