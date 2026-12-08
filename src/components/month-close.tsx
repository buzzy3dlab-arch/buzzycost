'use client';

import { useMemo, useState } from 'react';
import { Plus, Repeat, Trash2 } from 'lucide-react';
import type { Data, Expense } from '../data';
import { displayDate, money, number, text, today } from '../format';
import { monthBounds, monthClose, monthFilament, monthName, monthOf, recentMonths } from '../month-close';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

const grams = new Intl.NumberFormat('pt-BR').format;
const kilos = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format;

export function MonthClose({ data, busy, save, onReview }: { data: Data; busy: boolean; save: Save; onReview: (month: string) => void }) {
  const [month, setMonth] = useState(() => monthOf(today()));
  const [adding, setAdding] = useState(false);
  const close = useMemo(() => monthClose(data, month), [data, month]);
  const filament = useMemo(() => monthFilament(data.supplies, month), [data.supplies, month]);
  const months = recentMonths(today());
  const { end } = monthBounds(month);

  async function stop(expense: Expense) {
    if (!window.confirm(`Parar de contar ${expense.name} depois de ${monthName(month)}?`)) return;
    await save({ ...data, expenses: data.expenses.map(item => item.id === expense.id ? { ...item, until: end } : item) },
      'A despesa deixa de repetir nos próximos meses.');
  }

  async function remove(expense: Expense) {
    if (expense.monthly && !window.confirm(`Excluir ${expense.name} de todos os meses? Para parar só daqui para frente, use Parar.`)) return;
    await save({ ...data, expenses: data.expenses.filter(item => item.id !== expense.id) }, `${expense.name}: despesa excluída.`, undefined,
      { undoable: true });
  }

  return <section className="panel month-close" aria-labelledby="month-close-title">
    <div className="panel-head">
      <h2 id="month-close-title">Fechamento do mês</h2>
      <Select label="Mês" value={month} onChange={event => setMonth(event.target.value)}
        options={months.map(id => ({ id, name: monthName(id) }))} />
    </div>
    <dl className="month-numbers">
      <div><dt>Vendas</dt><dd>{money(close.revenue)}<small>{close.sales} {close.sales === 1 ? 'venda' : 'vendas'}</small></dd></div>
      <div><dt>{close.pending ? 'Lucro estimado das vendas' : 'Lucro das vendas'}</dt><dd>{money(close.salesProfit)}<small>Depois de custos e taxas</small></dd></div>
      <div><dt>Despesas do mês</dt><dd>− {money(close.spent)}<small>{close.expenses.length} {close.expenses.length === 1 ? 'conta' : 'contas'}</small></dd></div>
      <div className="month-result" data-negative={close.profit < 0}><dt>{close.pending ? 'Resultado estimado' : 'Lucro real'}</dt>
        <dd>{money(close.profit)}<small>{close.pending ? 'Falta conferir o custo de algumas vendas' : 'O que sobrou de verdade'}</small></dd></div>
      <div><dt>Recebido no mês</dt><dd>{money(close.received)}<small>Pagamentos e vendas</small></dd></div>
      <div><dt>A receber hoje</dt><dd>{money(close.receivable)}<small>Saldo das encomendas</small></dd></div>
    </dl>
    {close.pending > 0 && <div className="month-pending" role="status">
      <p><strong>{close.pending === 1 ? '1 venda' : `${close.pending} vendas`}</strong> do mês sem custo conferido: o lucro pode estar maior do que é.
        Recebido e A receber mostram o dinheiro de verdade.</p>
      <Button size="small" onClick={() => onReview(month)}>Conferir vendas</Button>
    </div>}
    {filament.rows.length > 0 && <div className="month-filament">
      <h3>Filamento de {monthName(month)}</h3>
      <p>{kilos((filament.used + filament.lost) / 1000)} kg · {money(filament.cost)}
        {filament.lost > 0 && <> · <span className="month-filament-lost">perdas com falhas {grams(filament.lost)} g ({money(filament.lostCost)},{' '}
          {Math.round(filament.lost / (filament.used + filament.lost) * 100)}%)</span></>}</p>
      <ul>{filament.rows.map(({ supply, used, lost, cost }) => <li key={supply.id}>
        <span className="roll-swatch" style={supply.color ? { background: supply.color } : undefined} data-empty={!supply.color || undefined}
          aria-hidden="true" />
        <span><strong>{supply.name}</strong>
          <small>{grams(used)} g em peças{lost > 0 ? ` · ${grams(lost)} g em falhas` : ''}</small></span>
        <strong>{money(cost)}</strong>
      </li>)}</ul>
    </div>}
    <div className="month-expenses">
      <div className="panel-head">
        <h3>Despesas de {monthName(month)}</h3>
        <Button size="small" disabled={busy} onClick={() => setAdding(true)}><Plus aria-hidden="true" /> Adicionar despesa</Button>
      </div>
      {close.expenses.length ? <ul>{close.expenses.map(expense => <li key={expense.id}>
        <span><strong>{expense.name}</strong>
          <small>{expense.monthly ? <><Repeat aria-hidden="true" /> Todo mês desde {displayDate(expense.date)}</> : displayDate(expense.date)}</small></span>
        <strong>{money(expense.amount)}</strong>
        <span className="row">
          {expense.monthly && !expense.until && <Button size="small" disabled={busy} onClick={() => void stop(expense)}>Parar</Button>}
          <Button size="small" disabled={busy} aria-label={`Excluir despesa ${expense.name}`} onClick={() => void remove(expense)}>
            <Trash2 aria-hidden="true" /></Button>
        </span>
      </li>)}</ul> : <p className="empty">Cadastre as contas do mês (DAS, energia, internet, Nuvemshop, manutenção) para ver o lucro real.</p>}
    </div>
    {adding && <ExpenseForm month={month} busy={busy} onClose={() => setAdding(false)}
      onSave={expense => save({ ...data, expenses: [...data.expenses, expense] }, 'Despesa registrada.')} />}
  </section>;
}

function ExpenseForm({ month, busy, onSave, onClose }: {
  month: string; busy: boolean; onSave: (expense: Expense) => Promise<boolean>; onClose: () => void;
}) {
  const [error, setError] = useState('');
  const day = monthOf(today()) === month ? today() : monthBounds(month).start;
  return <CatalogDialog title="Nova despesa" onClose={onClose}>
    <form onSubmit={submitData(async values => {
      if (busy) return;
      const name = text(values, 'name');
      const amount = Math.round(number(values, 'amount') * 100) / 100;
      if (!name || !(amount > 0)) return setError('Informe a descrição e o valor.');
      const expense: Expense = { id: crypto.randomUUID(), name, amount, date: text(values, 'date'),
        ...(values.has('monthly') ? { monthly: true } : {}) };
      if (await onSave(expense)) onClose();
      else setError('Não foi possível salvar a despesa. Tente novamente.');
    })}>
      <Field label="Descrição" name="name" maxLength={160} required placeholder="Ex.: DAS, energia, bico novo" />
      <div className="fields">
        <Numeric label="Valor (R$)" name="amount" value="" min={0.01} max={1e12} step={0.01} />
        <Field label="Data" name="date" type="date" defaultValue={day} max="9999-12-31" required />
      </div>
      <label className="check"><input type="checkbox" name="monthly" /> Repete todo mês (ex.: DAS, internet, plano da loja)</label>
      {error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Salvar despesa</Submit>
    </form>
  </CatalogDialog>;
}
