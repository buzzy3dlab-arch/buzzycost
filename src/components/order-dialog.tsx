'use client';

import { useState } from 'react';
import type { Data, Order, Product } from '../data';
import { number, text, today } from '../format';
import { proposalDates } from '../proposals';
import { initialOrderStage } from '../orders';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { CustomerOptions } from './customers';
import { Button } from './ui/button';
import { Field, Numeric, Submit, submitData } from './ui/form';

export function OrderDialog({ order, product, customer, data, busy, save, onClose, onCreated, reload }: {
  order?: Order; product?: Product; customer?: string; data: Data; busy: boolean; save: Save; onClose: () => void;
  onCreated?: (id: string) => void; reload?: () => void;
}) {
  const [defaultDue] = useState(() => order ? order.dueDate : proposalDates(data.settings, today()).dueDate);
  const [units, setUnits] = useState(String(order?.units ?? product?.units ?? 1));
  const [agreed, setAgreed] = useState<string | null>(order ? String(order.total) : null);
  const [error, setError] = useState('');
  const estimate = product ? product.price * Number(units) : 0;
  const total = agreed ?? (product && Number(units) > 0 && estimate <= 1e12 ? estimate.toFixed(2) : '');

  async function saveOrder(form: FormData) {
    if (busy) return;
    const current = order && data.orders.find(item => item.id === order.id);
    if (order && !current) {
      setError('Esta encomenda saiu do quadro.');
      return;
    }
    const name = text(form, 'name');
    if (!name) {
      setError('Informe o nome da peça.');
      return;
    }
    const next: Order = {
      ...current,
      id: current?.id ?? crypto.randomUUID(), productId: current?.productId ?? product?.id,
      name, customer: text(form, 'customer') || undefined, dueDate: text(form, 'dueDate') || undefined,
      units: number(form, 'units'), total: number(form, 'total'), status: current?.status ?? initialOrderStage(current?.productId ?? product?.id),
      payments: current ? current.payments : [], updatedAt: new Date().toISOString(),
      productionPlan: current?.productionPlan ?? (product?.inputs ? { units: product.units, inputs: product.inputs } : undefined)
    };
    const orders = current ? data.orders.map(item => item.id === current.id ? next : item) : [...data.orders, next];
    setError('');
    if (await save({ ...data, orders }, current ? 'Encomenda atualizada.' : 'Encomenda cadastrada.')) {
      onClose();
      if (!current) onCreated?.(next.id);
    }
    else setError('Não foi possível salvar a encomenda. Tente novamente.');
  }

  return <CatalogDialog title={order ? 'Editar encomenda' : 'Nova encomenda'} onClose={onClose}>
    <form className="order-form" onSubmit={submitData(saveOrder)}>
      <Field label="Peça" name="name" maxLength={160} required defaultValue={order?.name ?? product?.name} />
      <Field label="Cliente (opcional)" name="customer" maxLength={160} defaultValue={order?.customer ?? customer} list="order-customers"
        autoComplete="off" />
      <CustomerOptions id="order-customers" data={data} />
      <div className="fields">
        <Numeric label="Quantidade" name="units" value={units} onChange={event => setUnits(event.target.value)} min={1} max={1e6} step={1} />
        <Numeric label="Valor total combinado (R$)" name="total" value={total} onChange={event => setAgreed(event.target.value)} max={1e12} step={0.01} />
      </div>
      <Field label="Prazo de entrega (opcional)" name="dueDate" type="date" defaultValue={defaultDue} max="9999-12-31" />
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p>
        <Button onClick={reload}>Recarregar no formulário</Button>
      </div> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Salvar encomenda</Submit>
    </form>
  </CatalogDialog>;
}
