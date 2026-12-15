'use client';

import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { defaultDirect } from '../catalog';
import type { Channel, Data } from '../data';
import { decimal, money, number, text } from '../format';
import { defaultNuvemshop, nuvemshopPlanNames, nuvemshopRate, nuvemshopRatesUrl,
  type NuvemshopDays, type NuvemshopPlan } from '../nuvemshop';
import type { Save } from '../use-workspace';
import { feeLabel, nuvemPagoMethods, nuvemshopPayoutOptions, nuvemshopPlanOptions } from './nuvemshop-fees';
import { dueMaintenance, printedHours } from '../maintenance';
import { PrinterCare } from './printer-care';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

const labels = {
  printers: { title: 'Impressoras', description: 'Cadastre as máquinas usadas na produção.', add: 'Nova impressora',
    columns: ['Impressora', 'Aquisição', 'Potência média', 'Vida útil', 'Horas impressas', 'Base', 'Ações'] },
  channels: { title: 'Canais de venda', description: 'Configure a Nuvemshop, a venda direta e outros canais.', add: 'Novo canal',
    columns: ['Canal', 'Taxa percentual', 'Taxa por lote', 'Status', 'Ações'] }
};
type RegistryKey = keyof typeof labels;

export function Registry({ kind, data, busy, save, live }: {
  kind: RegistryKey; data: Data; busy: boolean; save: Save; live?: ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [caring, setCaring] = useState<string | null>(null);
  const caredPrinter = data.printers.find(item => item.id === caring);
  const careDue = new Set(kind === 'printers' ? dueMaintenance(data).map(entry => entry.printer.id) : []);
  const channels: Channel[] = data.channels.some(item => item.id === 'direct') ? data.channels : [defaultDirect, ...data.channels];
  const items = kind === 'printers' ? data.printers : channels;
  const selected = items.find(item => item.id === editing);
  const labelsForKind = labels[kind];

  async function saveItem(form: FormData) {
    const base = { id: selected?.id ?? crypto.randomUUID(), name: text(form, 'name') };
    const replace = <T extends { id: string }>(list: T[], item: T) =>
      selected ? list.map(record => record.id === selected.id ? item : record) : [...list, item];
    const next = { ...data };
    const previous = data.printers.find(item => item.id === selected?.id);
    if (kind === 'printers') next.printers = replace(data.printers, {
      ...previous, ...base, price: number(form, 'price'), watts: number(form, 'watts'),
      life: number(form, 'life'), estimated: form.has('estimated'), archived: selected?.archived
    });
    if (kind === 'channels') next.channels = replace(channels, {
      ...base, fee: number(form, 'fee'), fixed: number(form, 'fixed'), confirmed: form.has('confirmed'),
      archived: base.id === 'direct' ? undefined : selected?.archived
    });
    if (await save(next, 'Cadastro salvo.')) setEditing(null);
  }

  async function toggleArchive(item: Data[RegistryKey][number]) {
    if (busy || (kind === 'channels' && item.id === 'direct')) return;
    const archived = !item.archived;
    const next = { ...data, [kind]: data[kind].map(record => record.id === item.id ? { ...record, archived } : record) };
    if (await save(next, archived ? 'Cadastro arquivado.' : 'Cadastro reativado.') && editing === item.id) setEditing(null);
  }

  function rowCells(item: Data[RegistryKey][number]) {
    const builtIn = kind === 'channels' && item.id === 'direct';
    const name = <>{!builtIn && item.name === 'Nuvemshop' && kind === 'channels' ? 'Nuvemshop (personalizado)' : item.name}
      {!builtIn && item.archived && <> <Tag neutral>Arquivado</Tag></>}</>;
    const values = 'watts' in item
      ? [name, money(item.price), `${decimal(item.watts)} W`, `${decimal(item.life)} h`, <span className="printer-hours">
        {decimal(printedHours(data, item))} h
        {careDue.has(item.id) && <Tag>Manutenção</Tag>}</span>,
        <Tag neutral={!item.estimated}>{item.estimated ? 'Estimativa' : 'Informado'}</Tag>]
      : [name, `${decimal(item.fee)}%`, money(item.fixed),
        <Tag neutral={item.confirmed}>{item.confirmed ? 'Confirmada' : 'Não confirmada'}</Tag>];
    return [...values, <div className="row">
      <Button size="small" disabled={busy} onClick={() => setEditing(item.id)}>Editar</Button>
      {'watts' in item && <Button size="small" disabled={busy} onClick={() => setCaring(item.id)}>Manutenção</Button>}
      {!builtIn && <Button size="small" disabled={busy} onClick={() => void toggleArchive(item)}>
        {item.archived ? 'Reativar' : 'Arquivar'}
      </Button>}
    </div>];
  }

  return <>
    <PageTitle title={labelsForKind.title} description={labelsForKind.description}>
      <Button variant="primary" onClick={() => setEditing('new')}><Plus /> {labelsForKind.add}</Button>
    </PageTitle>
    {kind === 'channels' && <NuvemshopChannel data={data} busy={busy} save={save} />}
    {caredPrinter && <PrinterCare key={caredPrinter.id} printer={caredPrinter} data={data} busy={busy} save={save} onClose={() => setCaring(null)} />}
    <section className="panel">
      {editing && <form key={editing} className="inline-form" onSubmit={submitData(saveItem)}>
        <h2>{selected ? 'Editar cadastro' : labelsForKind.add}</h2>
        <div className="fields">
          <Field label="Nome" name="name" defaultValue={selected?.name} maxLength={160} required />
          {kind === 'printers' && <>
            <Numeric label="Aquisição (R$)" name="price" value={selected && 'price' in selected ? selected.price : 0} step={0.01} />
            <Numeric label="Potência média (W)" name="watts" value={selected && 'watts' in selected ? selected.watts : 150} />
            <Numeric label="Vida útil (h)" name="life" min={0.01} value={selected && 'life' in selected ? selected.life : 5000} />
            <p className="field-hint">Vida útil: horas de operação previstas. A calculadora usa esse dado para dividir o custo da máquina entre as peças.</p>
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
      <Table cardsOnMobile labeled columns={labelsForKind.columns} items={items} cells={rowCells} empty="Nenhum cadastro encontrado." />
    </section>
    {live}
  </>;
}

function NuvemshopChannel({ data, busy, save }: { data: Data; busy: boolean; save: Save }) {
  const profile = data.settings.nuvemshop ?? defaultNuvemshop;
  const [draft, setDraft] = useState<typeof profile | null>(null);

  return <section className="panel registry-nuvemshop" aria-labelledby="nuvemshop-channel">
    <div className="panel-head">
      <h2 id="nuvemshop-channel">Nuvemshop</h2>
      {!draft && <Button size="small" disabled={busy} onClick={() => setDraft(profile)}>Configurar Nuvemshop</Button>}
    </div>
    <p>Plano {nuvemshopPlanNames[profile.plan]} · recebimento no cartão em {profile.days} dias</p>
    <Table cardsOnMobile labeled columns={['Pagamento', 'Taxa base por pedido', 'Status']} items={nuvemPagoMethods}
      cells={method => {
        const rate = nuvemshopRate(profile, method.id);
        const status = method.id === 'card' ? rate.confirmed ? 'Confirmada na loja' : 'Confira no painel da loja' : 'Taxa pública';
        return [method.name, feeLabel(rate), <Tag neutral={rate.confirmed}>{status}</Tag>];
      }} empty="Nenhuma taxa disponível." />
    {draft && <form className="inline-form" onSubmit={submitData(async () => {
      if (busy) return;
      if (await save({ ...data, settings: { ...data.settings, nuvemshop: draft } }, 'Configuração da Nuvemshop salva.')) setDraft(null);
    })}>
      <div className="fields">
        <Select label="Plano Nuvemshop" value={draft.plan} options={nuvemshopPlanOptions}
          onChange={event => setDraft({ ...draft, plan: event.target.value as NuvemshopPlan, confirmed: false })} />
        <Select label="Receber no cartão em" value={draft.days} options={nuvemshopPayoutOptions}
          onChange={event => setDraft({ ...draft, days: Number(event.target.value) as NuvemshopDays, confirmed: false })} />
      </div>
      <label className="check"><input type="checkbox" checked={draft.confirmed}
        onChange={event => setDraft({ ...draft, confirmed: event.target.checked })} /> Conferi as taxas de cartão no painel da loja</label>
      <p>O plano e o prazo salvos são usados nas novas cotações.</p>
      <div className="row"><Submit busy={busy}>Salvar Nuvemshop</Submit><Button onClick={() => setDraft(null)}>Cancelar</Button></div>
    </form>}
    <p>Taxas extras de parcelamento ou outro provedor podem ser informadas na calculadora.</p>
    <a className="registry-rate-source" href={nuvemshopRatesUrl} target="_blank" rel="noreferrer">Ver taxas do Nuvem Pago</a>
  </section>;
}
