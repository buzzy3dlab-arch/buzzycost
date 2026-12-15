'use client';

import { useMemo, useState } from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import type { Data, Order, OrderItem, Product } from '../data';
import { displayDate, money, text, today } from '../format';
import { approveProposal, openProposalsFor, proposalDates, proposalNumber, proposalTotal } from '../proposals';
import { deleteOrder, orderItems, withItems } from '../orders';
import { allocateReadyUnits, NO_FILAMENT, planFilamentGrams, planMainRoll, readyStocks } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { CustomerOptions } from './customers';
import { Button } from './ui/button';
import { Field, Select, Submit, submitData } from './ui/form';

type Row = {
  id: string; name: string; units: string; total: string | null; productId?: string;
  productionPlan?: OrderItem['productionPlan']; unitPrice?: number; profitReview?: OrderItem['profitReview'];
  /** An explicit allocation; otherwise the form suggests as many ready pieces as fit. */
  ready?: string;
  /** Price per piece of a typed value, kept while the quantity changes. */
  perPiece?: number;
};

const productRow = (product: Product): Row => ({
  id: crypto.randomUUID(), name: product.name, units: String(product.units), total: null, productId: product.id,
  productionPlan: product.inputs ? { units: product.units, inputs: product.inputs } : undefined, unitPrice: product.price
});
const itemRow = (item: OrderItem): Row => ({
  id: item.id, name: item.name, units: String(item.units), total: String(item.total), productId: item.productId,
  productionPlan: item.productionPlan, ready: item.readyUnits ? String(item.readyUnits) : undefined, profitReview: item.profitReview
});

/** A new quantity keeps the price per piece: 70 pieces for R$ 385 become 28 for R$ 154, whether the value was typed or not. */
function withUnits(row: Row, units: string): Partial<Row> {
  const before = Number(row.units);
  const after = Number(units);
  const total = Number(row.total);
  if (row.total === null || !row.total.trim() || !Number.isFinite(total)) return { units };
  // The price per piece is taken once, when the quantity first changes after the value was typed, so typing 1 then 12 does not drift.
  const perPiece = row.perPiece ?? (before > 0 ? total / before : undefined);
  if (perPiece === undefined) return { units };
  return { units, perPiece, ...(after > 0 ? { total: (Math.round(perPiece * after * 100) / 100).toFixed(2) } : {}) };
}

function rowTotal(row: Row) {
  if (row.total !== null) return row.total;
  const units = Number(row.units);
  const estimate = row.unitPrice !== undefined && units > 0 ? row.unitPrice * units : NaN;
  return Number.isFinite(estimate) && estimate <= 1e12 ? estimate.toFixed(2) : '';
}

export function OrderDialog({ order, product, items, customer, notes, data, busy, save, onClose, onCreated, reload }: {
  order?: Order; product?: Product; items?: OrderItem[]; customer?: string; notes?: string; data: Data; busy: boolean; save: Save;
  onClose: () => void; onCreated?: (id: string) => void; reload?: () => void;
}) {
  const [defaultDue] = useState(() => order ? order.dueDate : proposalDates(data.settings, today()).dueDate);
  const stock = useMemo(() => readyStocks(data, order?.id), [data, order?.id]);
  const [rows, setRows] = useState<Row[]>(() => order ? orderItems(order).map(item => ({ ...itemRow(item), ready: String(item.readyUnits ?? 0) }))
    : items?.length ? items.map(itemRow) : product ? [productRow(product)]
    : [{ id: crypto.randomUUID(), name: '', units: '1', total: null }]);
  const readyQuantities = allocateReadyUnits(rows.map(row => ({
    productId: row.productId, units: Math.max(0, Math.floor(Number(row.units) || 0)),
    readyUnits: row.ready === undefined ? undefined : Math.max(0, Math.round(Number(row.ready) || 0))
  })), stock);
  const freeFor = (row: Row) => {
    const inOtherRows = rows.reduce((sum, other, index) =>
      other.id !== row.id && other.productId === row.productId ? sum + readyQuantities[index] : sum, 0);
    return row.productId ? Math.max(0, (stock.get(row.productId) ?? 0) - inOtherRows) : 0;
  };
  const [error, setError] = useState('');
  const [customerName, setCustomerName] = useState(order?.customer ?? customer ?? '');
  // A new order for a customer with a quote still waiting: the quote should become the order, not sit beside it.
  const waiting = order ? [] : openProposalsFor(data, customerName, today());
  const rolls = data.supplies.filter(supply => supply.filamentType && !supply.archived);
  const firstPlan = rows.find(row => planFilamentGrams(row.productionPlan, 1) > 0)?.productionPlan;
  const automaticRoll = planMainRoll(firstPlan, data.supplies);
  const savedRoll = automaticRoll && firstPlan?.inputs.materials[0]?.supplyId === automaticRoll.id;
  const products = data.products.filter(item => !rows.some(row => row.productId === item.id));
  const sum = rows.reduce((total, row) => total + (Number(rowTotal(row)) || 0), 0);
  const several = rows.length > 1;

  // A piece added from the catalog takes the place of an empty line, so the form never asks to fill or remove it.
  const blank = (row: Row) => !row.name.trim() && !row.productId && !row.total?.trim();
  const addProduct = (id: string) => {
    const chosen = data.products.find(item => item.id === id);
    if (chosen) setRows(current => [...current.filter(row => !blank(row)), productRow(chosen)]);
  };
  const catalogOptions = [{ id: '', name: 'Escolha uma peça…' }, ...products.map(item => ({ id: item.id, name: `${item.name} · ${money(item.price)}` }))];
  const startsEmpty = !order && rows.length === 1 && blank(rows[0]) && products.length > 0;
  const update = (id: string, change: Partial<Row>) => setRows(current => current.map(row => row.id === id ? { ...row, ...change } : row));

  async function saveOrder(form: FormData) {
    if (busy) return;
    const current = order && data.orders.find(item => item.id === order.id);
    if (order && !current) {
      setError('Esta encomenda saiu do quadro.');
      return;
    }
    const pieces: OrderItem[] = [];
    for (const [index, row] of rows.entries()) {
      const name = row.name.trim().replace(/\s+/g, ' ');
      const units = Number(row.units);
      const total = Number(rowTotal(row));
      if (!name) return setError(several ? 'Informe o nome de todas as peças.' : 'Informe o nome da peça.');
      if (!Number.isSafeInteger(units) || units < 1 || units > 1e6) return setError(`Confira a quantidade de ${name}.`);
      if (!Number.isFinite(total) || total < 0 || total > 1e12) return setError(`Confira o valor de ${name}.`);
      const ready = readyQuantities[index];
      if (ready > freeFor(row)) return setError(`Só há ${freeFor(row)} peças prontas de ${name}.`);
      pieces.push({ id: row.id, name, units, total: Math.round(total * 100) / 100, productId: row.productId, productionPlan: row.productionPlan,
        ...(ready > 0 ? { readyUnits: ready } : {}), ...(row.profitReview ? { profitReview: row.profitReview } : {}) });
    }
    const fileLink = text(form, 'fileLink');
    if (fileLink && !/^https?:\/\/\S+$/i.test(fileLink)) return setError('O link do arquivo deve começar com http:// ou https://.');
    const base: Order = {
      ...(current ?? { id: crypto.randomUUID(), payments: [],
        status: pieces.every(item => item.readyUnits === item.units) ? 'ready' : pieces.every(item => item.productId) ? 'queued' : 'file' }),
      name: pieces[0].name, units: pieces[0].units, total: pieces[0].total,
      customer: text(form, 'customer') || undefined, dueDate: text(form, 'dueDate') || undefined,
      notes: text(form, 'notes') || undefined, fileLink: fileLink || undefined,
      filamentId: text(form, 'filamentId') || undefined, updatedAt: new Date().toISOString()
    };
    const next = withItems(base, pieces);
    const orders = current ? data.orders.map(item => item.id === current.id ? next : item) : [...data.orders, next];
    setError('');
    if (await save({ ...data, orders }, current ? 'Encomenda atualizada.' : 'Encomenda cadastrada.')) {
      onClose();
      if (!current) onCreated?.(next.id);
    } else setError('Não foi possível salvar a encomenda. Tente novamente.');
  }

  async function fromProposal(proposalId: string) {
    if (busy) return;
    const id = crypto.randomUUID();
    const next = approveProposal(data, proposalId, id, new Date().toISOString());
    if (!next) return setError('Este orçamento já virou encomenda.');
    setError('');
    if (await save(next, 'Aprovação registrada. Encomenda criada a partir do orçamento.')) {
      onClose();
      onCreated?.(id);
    } else setError('Não foi possível usar o orçamento. Tente novamente.');
  }

  async function remove() {
    const current = order && data.orders.find(item => item.id === order.id);
    if (busy || !current) return;
    const paid = (current.payments ?? []).reduce((total, payment) => total + payment.amount, 0);
    const warnings = [
      current.status === 'delivered' && 'Ela já foi entregue: a venda também sai de Vendas.',
      paid > 0 && `Os pagamentos registrados (${money(paid)}) também serão apagados.`,
      data.proposals.some(item => item.orderId === current.id) && 'O orçamento dela volta a aguardar aprovação.'
    ].filter(Boolean);
    if (!window.confirm([`Excluir a encomenda ${current.name}${current.customer ? ` de ${current.customer}` : ''}?`,
      'O filamento e os insumos descontados voltam ao estoque.', ...warnings].join('\n\n'))) return;
    if (await save(deleteOrder(data, current.id), 'Encomenda excluída.', undefined, { undoable: true })) onClose();
    else setError('Não foi possível excluir a encomenda. Tente novamente.');
  }

  return <CatalogDialog title={order ? 'Editar encomenda' : 'Nova encomenda'} onClose={onClose}>
    <form className="order-form" onSubmit={submitData(saveOrder)}>
      <Field label="Cliente (opcional)" name="customer" maxLength={160} value={customerName} list="order-customers"
        autoComplete="off" onChange={event => setCustomerName(event.target.value)} />
      <CustomerOptions id="order-customers" data={data} />
      {waiting.length > 0 && <div className="order-quote-match" role="status">
        <p><strong>{waiting.length === 1 ? `${waiting[0].customer} tem um orçamento aguardando resposta.`
          : `${waiting[0].customer} tem ${waiting.length} orçamentos aguardando resposta.`}</strong>{' '}
          Se o cliente aprovou, use o orçamento: a encomenda sai com as peças, o valor e o prazo dele, e o orçamento fica aprovado.</p>
        <ul>{waiting.slice(0, 3).map(proposal => <li key={proposal.id}>
          <span>{proposalNumber(proposal)} · {proposal.name} · {money(proposalTotal(proposal))}
            <small>Validade {displayDate(proposal.validUntil)}</small></span>
          <Button size="small" variant="primary" disabled={busy} onClick={() => void fromProposal(proposal.id)}>
            <FileText aria-hidden="true" /> Usar este orçamento</Button>
        </li>)}</ul>
      </div>}
      {startsEmpty && <div className="order-catalog-first">
        <Select label="Peça do catálogo" value="" onChange={event => addProduct(event.target.value)} options={catalogOptions} />
        <small>Ou digite abaixo uma peça avulsa.</small>
      </div>}
      <div className="order-rows">
        {rows.map((row, index) => <fieldset key={row.id} className="order-row">
          {several && <legend>Peça {index + 1}</legend>}
          <Field label={several ? `Nome da peça ${index + 1}` : 'Peça'} maxLength={160} required value={row.name}
            onChange={event => update(row.id, { name: event.target.value })} />
          <div className="fields">
            <Field label={several ? `Quantidade da peça ${index + 1}` : 'Quantidade'} type="number" inputMode="numeric" min={1} max={1e6} step={1}
              required value={row.units} onChange={event => update(row.id, withUnits(row, event.target.value))} />
            <Field label={several ? `Valor da peça ${index + 1} (R$)` : 'Valor total combinado (R$)'} type="number" inputMode="decimal"
              min={0} max={1e12} step={0.01} required value={rowTotal(row)} onChange={event => update(row.id, { total: event.target.value, perPiece: undefined })} />
          </div>
          {Number(row.units) > 1 && Number(rowTotal(row)) > 0 && <small className="order-row-unit">
            {money(Number(rowTotal(row)) / Number(row.units))} por peça · o valor acompanha a quantidade</small>}
          {row.productId && (freeFor(row) > 0 || readyQuantities[index] > 0) && <div className="order-ready">
            <Field label={`Peças prontas do estoque (${freeFor(row)} disponíveis)`} type="number" inputMode="numeric"
              min={0} max={freeFor(row)} step={1} value={row.ready === '' ? '' : readyQuantities[index]} required={false}
              onChange={event => update(row.id, { ready: event.target.value })} />
            <small>Prontas não descontam filamento nem insumos de novo.</small>
          </div>}
          {several && <Button size="small" className="order-row-remove" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>
            <Trash2 aria-hidden="true" /> Tirar peça {index + 1}</Button>}
        </fieldset>)}
      </div>
      <div className="row order-add">
        <Button size="small" onClick={() => setRows(current => [...current, { id: crypto.randomUUID(), name: '', units: '1', total: null }])}>
          <Plus aria-hidden="true" /> Adicionar peça</Button>
        {products.length > 0 && !startsEmpty && <Select label="Adicionar do catálogo" value="" onChange={event => addProduct(event.target.value)}
          options={catalogOptions} />}
      </div>
      {several && <p className="order-sum">Total da encomenda <strong>{money(sum)}</strong></p>}
      <Field label="Prazo de entrega (opcional)" name="dueDate" type="date" defaultValue={defaultDue} max="9999-12-31" />
      <label className="publication-caption">Detalhes (cor, tamanho, nome a gravar, acabamento)
        <textarea name="notes" rows={3} maxLength={1000} defaultValue={order?.notes ?? notes}
          placeholder="Ex.: azul e branco, 12 cm, escrever “Ana”" />
      </label>
      <Field label="Link do arquivo ou referência (opcional)" name="fileLink" type="url" maxLength={500} defaultValue={order?.fileLink}
        placeholder="https://… (Drive, Printables, foto)" />
      {rolls.length > 0 && <Select label="Filamento (baixa no estoque)" name="filamentId" defaultValue={order?.filamentId ?? ''}
        options={[{ id: '', name: automaticRoll ? `${savedRoll ? 'Do catálogo' : 'Automático'} (${automaticRoll.name})`
          : firstPlan ? 'Perguntar ao iniciar a impressão' : 'Nenhum' },
          ...rolls.map(roll => ({ id: roll.id, name: roll.name })), { id: NO_FILAMENT, name: 'Não descontar filamento' }]} />}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p>
        <Button onClick={reload}>Recarregar no formulário</Button>
      </div> : error && <p className="status error" role="alert">{error}</p>}
      <div className="row order-form-actions">
        <Submit busy={busy}>Salvar encomenda</Submit>
        {order && <Button disabled={busy} onClick={() => void remove()}><Trash2 aria-hidden="true" /> Excluir encomenda</Button>}
      </div>
    </form>
  </CatalogDialog>;
}
