'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Data, Order, PrintFailure } from '../data';
import { displayDate, money, text, today } from '../format';
import { itemOrder, orderItems } from '../orders';
import { filamentCost, orderFailures, orderRolls, supplyStock } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { Numeric, Select, Submit, submitData } from './ui/form';

const grams = new Intl.NumberFormat('pt-BR').format;

/** The printer an order prints on, to count the time lost in a failure. */
function orderPrinter(order: Order, data: Data) {
  const planned = orderItems(order).map(item => itemOrder(order, item))
    .map(piece => (piece.profitReview ?? piece.productionPlan)?.inputs.printerId).find(Boolean);
  const active = data.printers.filter(printer => !printer.archived);
  return active.find(printer => printer.id === planned) ?? active.find(printer => printer.id === data.settings.defaultPrinterId) ?? active[0];
}

export function FailureDialog({ order, data, busy, save, onClose }: {
  order: Order; data: Data; busy: boolean; save: Save; onClose: () => void;
}) {
  const rolls = data.supplies.filter(supply => supply.filamentType && !supply.archived);
  const [chosen, setChosen] = useState(() => {
    const used = orderRolls(order, data.supplies).map(roll => roll.id);
    return used.length ? used : rolls.length === 1 ? [rolls[0].id] : [];
  });
  const [error, setError] = useState('');
  const printer = orderPrinter(order, data);
  const failures = order.failures ?? [];
  const total = orderFailures(order);
  const others = rolls.filter(roll => !chosen.includes(roll.id));

  async function update(next: PrintFailure[], message: string) {
    if (busy) return false;
    const current = data.orders.find(item => item.id === order.id);
    if (!current) {
      setError('Esta encomenda saiu do quadro.');
      return false;
    }
    const updated: Order = { ...current, failures: next.length ? next : undefined, updatedAt: new Date().toISOString() };
    const ok = await save({ ...data, orders: data.orders.map(item => item.id === order.id ? updated : item) }, message);
    if (!ok) setError('Não foi possível salvar. Tente novamente.');
    return ok;
  }

  async function register(form: FormData) {
    const lost = chosen.flatMap(id => {
      const value = Number(form.get(`roll-${id}`) || 0);
      return value > 0 ? [{ supplyId: id, grams: Math.round(value) }] : [];
    });
    if (!lost.length) return setError('Informe quantos gramas de filamento foram perdidos.');
    const minutes = Math.round(Number(form.get('minutes') || 0));
    const cost = lost.reduce((sum, item) => {
      const roll = data.supplies.find(supply => supply.id === item.supplyId);
      return sum + (roll ? filamentCost(roll, item.grams) : 0);
    }, 0);
    const failure: PrintFailure = {
      id: crypto.randomUUID(), date: today(), rolls: lost, cost: Math.round(cost * 100) / 100,
      ...(minutes > 0 ? { minutes } : {}), ...(minutes > 0 && printer ? { printerId: printer.id } : {}),
      ...(text(form, 'note') ? { note: text(form, 'note') } : {})
    };
    setError('');
    if (await update([...failures, failure], `Falha registrada: ${grams(lost.reduce((sum, item) => sum + item.grams, 0))} g saíram do estoque.`)) {
      onClose();
    }
  }

  const rollName = (id: string) => data.supplies.find(supply => supply.id === id)?.name ?? 'Filamento excluído';

  return <CatalogDialog title={`Falha de impressão · ${order.name}`} onClose={onClose}>
    {failures.length > 0 && <div className="failure-list">
      <p><strong>{failures.length === 1 ? '1 falha' : `${failures.length} falhas`}</strong> · {grams(total.grams)} g perdidos · {money(total.cost)}</p>
      <ul>{failures.map(failure => <li key={failure.id}>
        <span>{displayDate(failure.date)} · {failure.rolls.map(item => `${rollName(item.supplyId)} ${grams(item.grams)} g`).join(' + ')}
          {failure.minutes ? ` · ${failure.minutes} min` : ''} · {money(failure.cost)}
          {failure.note && <small>{failure.note}</small>}</span>
        <Button size="small" aria-label={`Excluir falha de ${displayDate(failure.date)}`} disabled={busy} onClick={() => {
          if (window.confirm('Excluir esta falha? O filamento volta para o estoque.')) {
            void update(failures.filter(item => item.id !== failure.id), 'Falha excluída. O filamento voltou ao estoque.');
          }
        }}><Trash2 aria-hidden="true" /></Button>
      </li>)}</ul>
    </div>}
    <form className="failure-form" onSubmit={submitData(register)}>
      <p>Informe quanto filamento foi perdido em cada rolo. Use o peso que o fatiador mostrava até o ponto da falha ou pese a peça perdida. O filamento sai do estoque e o custo entra na encomenda.</p>
      {!rolls.length && <p>Cadastre seus filamentos em Insumos para descontar a perda.</p>}
      {chosen.map(id => {
        const roll = data.supplies.find(supply => supply.id === id);
        return roll && <div key={id} className="failure-roll">
          <span className="roll-swatch" style={roll.color ? { background: roll.color } : undefined} data-empty={!roll.color || undefined}
            aria-hidden="true" />
          <Numeric label={`${roll.name} perdido (g)`} name={`roll-${id}`} step={1} min={0} max={100_000} required={false} />
          <small>{grams(supplyStock(roll).quantity)} g no rolo</small>
        </div>;
      })}
      {others.length > 0 && <Select label={chosen.length ? 'Perdeu filamento de outro rolo?' : 'Rolo usado'} value=""
        options={[{ id: '', name: 'Escolha o rolo…' }, ...others.map(roll => ({ id: roll.id, name: roll.name }))]}
        onChange={event => event.target.value && setChosen(current => [...current, event.target.value])} />}
      <div className="fields">
        <Numeric label="Tempo de impressão perdido (min)" name="minutes" step={1} min={0} max={100_000} required={false} />
        <label>O que aconteceu? (opcional)
          <input name="note" maxLength={160} placeholder="Descolou da mesa, entupiu, faltou filamento…" />
        </label>
      </div>
      {printer && <small>O tempo perdido conta nas horas da {printer.name} para a manutenção.</small>}
      {error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Registrar falha</Submit>
    </form>
  </CatalogDialog>;
}
