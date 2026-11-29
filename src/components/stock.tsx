'use client';

import { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { csv, stockBalances, type Data, type Movement } from '../data';
import { decimal, displayDate, download, number, text, today } from '../format';
import type { Notify, Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

export function Stock({ data, busy, save, notify }: { data: Data; busy: boolean; save: Save; notify: Notify }) {
  const [form, setForm] = useState(false);
  const [filamentId, setFilamentId] = useState('');
  const balances = useMemo(() => stockBalances(data.stock), [data.stock]);
  const records = useMemo(() => data.stock.filter(item => !filamentId || item.filamentId === filamentId).reverse()
    .sort((a, b) => b.date.localeCompare(a.date)), [data.stock, filamentId]);
  const historyOptions = useMemo(() => {
    const options = new Map(data.stock.map(item => [item.filamentId, item.filamentName]));
    for (const filament of data.filaments) options.set(filament.id, filament.name);
    return [...options].map(([id, name]) => ({ id, name }));
  }, [data.stock, data.filaments]);
  const selected = data.filaments.filter(x => !filamentId || x.id === filamentId);
  const total = selected.reduce((sum, item) => sum + (balances.get(item.id) ?? 0), 0);

  async function add(values: FormData) {
    const filament = data.filaments.find(item => item.id === text(values, 'filament'));
    if (!filament) {
      notify({ message: 'Selecione um filamento ativo.', error: true });
      return;
    }
    const movement: Movement = { id: crypto.randomUUID(), filamentId: filament.id, filamentName: filament.name,
      grams: number(values, 'grams'), direction: text(values, 'direction') === 'out' ? 'out' : 'in',
      date: text(values, 'date'), note: text(values, 'note') };
    if (await save({ ...data, stock: [...data.stock, movement] }, 'Movimento registrado.')) {
      setFilamentId(filament.id);
      setForm(false);
    }
  }

  return <>
    <PageTitle title="Estoque" description="Registre entradas e saídas de filamento em gramas.">
      <Button variant="primary" disabled={!data.filaments.length} onClick={() => setForm(!form)} aria-expanded={form}>
        <Plus /> {form ? 'Fechar formulário' : 'Registrar movimento'}
      </Button>
    </PageTitle>
    {!data.filaments.length && <p className="status">Cadastre um filamento para registrar movimentos.</p>}
    <div className="dashboard-grid">
      <section className="panel inventory-balance"><h2>Saldo de filamento</h2><strong>{decimal(total)} g</strong>
        <Select label="Filtrar por filamento" value={filamentId} onChange={event => setFilamentId(event.target.value)}
          options={[{ id: '', name: 'Todos os filamentos' }, ...historyOptions]} />
        <Table columns={['Filamento', 'Saldo']} empty="Nenhum filamento ativo neste filtro."
          items={selected} filter={filamentId} cells={x => [x.name, `${decimal(balances.get(x.id) ?? 0)} g`]} />
      </section>
      <section className="panel"><div className="panel-head"><h2>Movimentações</h2>
        <Button disabled={!records.length} onClick={() => download('buzzy-estoque.csv', csv([
          ['Data', 'Filamento', 'Tipo', 'Gramas', 'Motivo'],
          ...records.map(item => [item.date, item.filamentName, item.direction === 'in' ? 'Entrada' : 'Saída', item.grams, item.note])
        ]), 'text/csv;charset=utf-8')}><Download /> Exportar CSV</Button>
      </div>
        {form && <form className="inline-form" onSubmit={submitData(add)}>
          <div className="fields">
            <Select label="Filamento" name="filament" defaultValue={data.filaments.some(x => x.id === filamentId) ? filamentId : undefined} options={data.filaments} />
            <Select label="Tipo" name="direction" options={[{ id: 'in', name: 'Entrada' }, { id: 'out', name: 'Saída' }]} />
            <Numeric label="Quantidade (g)" name="grams" min={0.01} step={0.01} value="" />
            <Field label="Data" name="date" type="date" required defaultValue={today()} max={today()} />
          </div>
          <Field label="Motivo" name="note" required maxLength={160} placeholder="Compra, consumo na impressão ou ajuste" />
          <Submit busy={busy}>Salvar movimento</Submit>
        </form>}
        <Table columns={['Data', 'Filamento', 'Tipo', 'Quantidade', 'Motivo']} empty="Nenhum movimento registrado."
          items={records} filter={filamentId}
          cells={x => [displayDate(x.date), x.filamentName, <Tag neutral={x.direction === 'in'}>{x.direction === 'in' ? 'Entrada' : 'Saída'}</Tag>,
            `${decimal(x.grams)} g`, x.note]} />
      </section>
    </div>
  </>;
}
