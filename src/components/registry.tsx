'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data } from '../data';
import { decimal, money, number, text } from '../format';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Submit, submitData } from './ui/form';

const labels = {
  printers: { title: 'Impressoras', description: 'Cadastre as máquinas usadas na produção.', add: 'Nova impressora',
    columns: ['Impressora', 'Aquisição', 'Potência média', 'Vida útil', 'Base', 'Ações'] },
  channels: { title: 'Canais de venda', description: 'Edite a venda direta ou adicione outros canais. As taxas da Nuvemshop ficam na Calculadora.', add: 'Novo canal',
    columns: ['Canal', 'Taxa percentual', 'Taxa por lote', 'Status', 'Ações'] }
};
export type RegistryKey = keyof typeof labels;

export function Registry({ kind, data, busy, save }: {
  kind: RegistryKey; data: Data; busy: boolean; save: Save;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const selected = data[kind].find(item => item.id === editing);
  const labelsForKind = labels[kind];

  async function saveItem(form: FormData) {
    const base = { id: selected?.id ?? crypto.randomUUID(), name: text(form, 'name') };
    const replace = <T extends { id: string }>(list: T[], item: T) =>
      selected ? list.map(record => record.id === selected.id ? item : record) : [...list, item];
    const next = { ...data };
    if (kind === 'printers') next.printers = replace(data.printers, {
      ...base, price: number(form, 'price'), watts: number(form, 'watts'),
      life: number(form, 'life'), estimated: form.has('estimated')
    });
    if (kind === 'channels') next.channels = replace(data.channels, {
      ...base, fee: number(form, 'fee'), fixed: number(form, 'fixed'), confirmed: form.has('confirmed')
    });
    if (await save(next, 'Cadastro salvo.')) setEditing(null);
  }

  async function remove(id: string) {
    if (!window.confirm('Excluir este cadastro?')) return;
    const next = { ...data, [kind]: data[kind].filter(item => item.id !== id) };
    if (await save(next, 'Cadastro excluído.') && editing === id) setEditing(null);
  }

  function rowCells(item: Data[RegistryKey][number]) {
    const values = 'watts' in item
      ? [item.name, money(item.price), `${decimal(item.watts)} W`, `${decimal(item.life)} h`, <Tag neutral={!item.estimated}>{item.estimated ? 'Estimativa' : 'Informado'}</Tag>]
      : [item.name, `${decimal(item.fee)}%`, money(item.fixed), <Tag neutral={item.confirmed}>{item.confirmed ? 'Confirmada' : 'Não confirmada'}</Tag>];
    return [...values, <div className="row">
      <Button size="small" disabled={busy} onClick={() => setEditing(item.id)}>Editar</Button>
      <Button size="small" disabled={busy} onClick={() => void remove(item.id)}>Excluir</Button>
    </div>];
  }

  return <>
    <PageTitle title={labelsForKind.title} description={labelsForKind.description}>
      <Button variant="primary" onClick={() => setEditing('new')}><Plus /> {labelsForKind.add}</Button>
    </PageTitle>
    <section className="panel">
      {editing && <form key={editing} className="inline-form" onSubmit={submitData(saveItem)}>
        <h2>{selected ? 'Editar cadastro' : labelsForKind.add}</h2>
        <div className="fields">
          <Field label="Nome" name="name" defaultValue={selected?.name} maxLength={160} required />
          {kind === 'printers' && <>
            <Numeric label="Aquisição (R$)" name="price" value={selected && 'price' in selected ? selected.price : 0} step={0.01} />
            <Numeric label="Potência média (W)" name="watts" value={selected && 'watts' in selected ? selected.watts : 150} />
            <Numeric label="Vida útil (h)" name="life" min={0.01} value={selected && 'life' in selected ? selected.life : 5000} />
            <label className="check"><input name="estimated" type="checkbox" defaultChecked={selected && 'estimated' in selected ? selected.estimated : true} />
              Potência ou vida útil estimada</label>
          </>}
          {kind === 'channels' && <>
            <Numeric label="Taxa percentual (%)" name="fee" value={selected && 'fee' in selected ? selected.fee : 0} max={99.99} step={0.01} />
            <Numeric label="Taxa fixa por lote (R$)" name="fixed" value={selected && 'fixed' in selected ? selected.fixed : 0} step={0.01} />
            <label className="check"><input name="confirmed" type="checkbox" defaultChecked={Boolean(selected && 'confirmed' in selected && selected.confirmed)} />
              Taxas conferidas no canal</label>
          </>}
        </div>
        <div className="row"><Submit busy={busy}>Salvar cadastro</Submit><Button onClick={() => setEditing(null)}>Cancelar</Button></div>
      </form>}
      <Table columns={labelsForKind.columns} items={data[kind]} cells={rowCells} empty="Nenhum cadastro encontrado." />
    </section>
  </>;
}
