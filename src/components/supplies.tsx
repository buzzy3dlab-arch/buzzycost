'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data, Supply, SupplyPurchase } from '../data';
import { displayDate, money, number, searchKey, text, today } from '../format';
import { latestSupplyPurchase, maxSupplyQuantity, supplyPurchaseUnitCost, supplyUnitMoney } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Submit, submitData } from './ui/form';

type Editor = { mode: 'new' } | { mode: 'history' | 'buy' | 'rename'; id: string; purchaseId?: string };

export function Supplies({ data, busy, save, reload }: { data: Data; busy: boolean; save: Save; reload?: () => void }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const selected = editor?.mode !== 'new' && editor ? data.supplies.find(item => item.id === editor.id) : undefined;
  const purchase = editor?.mode === 'buy' ? selected?.purchases.find(entry => entry.id === editor.purchaseId) : undefined;
  const close = () => setEditor(null);
  const change = (item: Supply, message: string) => save({
    ...data, supplies: data.supplies.some(supply => supply.id === item.id)
      ? data.supplies.map(supply => supply.id === item.id ? item : supply)
      : [...data.supplies, item]
  }, message);

  function onSave(values: FormData) {
    if (busy || !editor || editor.mode === 'history') return Promise.resolve('');
    const name = editor.mode === 'buy' ? selected?.name : text(values, 'name');
    if (!name) return Promise.resolve('Informe o nome do insumo.');
    if (editor.mode !== 'buy' && data.supplies.some(item => item.id !== selected?.id && searchKey(item.name) === searchKey(name))) {
      return Promise.resolve('Já existe um insumo com esse nome.');
    }
    const item = selected ?? { id: crypto.randomUUID(), name, purchases: [] };
    if (editor.mode === 'rename') return change({ ...item, name }, 'Insumo atualizado.')
      .then(saved => saved ? '' : 'Não foi possível salvar o insumo.');
    const entry: SupplyPurchase = {
      id: purchase?.id ?? crypto.randomUUID(), date: text(values, 'date'),
      total: number(values, 'total'), quantity: number(values, 'quantity')
    };
    const purchases = purchase ? item.purchases.map(record => record.id === purchase.id ? entry : record) : [...item.purchases, entry];
    return change({ ...item, purchases }, purchase ? 'Compra atualizada.' : 'Compra registrada.')
      .then(saved => saved ? '' : 'Não foi possível salvar a compra.');
  }

  return <>
    <PageTitle title="Insumos">
      <Button variant="primary" disabled={busy} onClick={() => setEditor({ mode: 'new' })}><Plus aria-hidden="true" /> Novo insumo</Button>
    </PageTitle>
    <section className="panel supplies-panel" aria-label="Cadastro de insumos">
      <Table cardsOnMobile columns={['Insumo', 'Custo unitário', 'Última compra', 'Ações']}
        items={data.supplies} empty="Cadastre sua primeira compra de insumos para usar na Calculadora."
        cells={item => {
          const latest = latestSupplyPurchase(item);
          return [
            <div className="proposal-identity"><strong>{item.name}</strong>{item.archived && <Tag neutral>Arquivado</Tag>}</div>,
            <div className="proposal-identity"><strong>{latest ? supplyUnitMoney(supplyPurchaseUnitCost(latest)) : '—'}</strong><small>Por unidade</small></div>,
            <div className="proposal-identity">{latest ? <>
              <span>{displayDate(latest.date)}</span><small>{latest.quantity} un. · {money(latest.total)}</small>
            </> : <small>Sem compras registradas</small>}</div>,
            <div className="row">
              <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'buy', id: item.id })}>Registrar compra</Button>
              <Button size="small" onClick={() => setEditor({ mode: 'history', id: item.id })}>Histórico</Button>
            </div>
          ];
        }} />
    </section>
    {editor?.mode === 'history' && selected && <CatalogDialog title={`Compras de ${selected.name}`} onClose={close}>
      <div className="row supply-history">
        <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'rename', id: selected.id })}>Editar nome</Button>
        <Button size="small" disabled={busy} onClick={() => {
          void change({ ...selected, archived: !selected.archived }, selected.archived ? 'Insumo reativado.' : 'Insumo arquivado.').then(saved => {
            if (saved) close();
          });
        }}>{selected.archived ? 'Reativar insumo' : 'Arquivar insumo'}</Button>
      </div>
      <Table columns={['Data', 'Quantidade', 'Valor pago', 'Ações']}
        items={[...selected.purchases].reverse().sort((a, b) => b.date.localeCompare(a.date))}
        empty="Sem compras registradas."
        cells={item => [displayDate(item.date), `${item.quantity} un.`, money(item.total),
          <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'buy', id: selected.id, purchaseId: item.id })}>Corrigir compra</Button>]} />
    </CatalogDialog>}
    {editor && editor.mode !== 'history' && (editor.mode === 'new' || selected) &&
      <SupplyForm key={editor.mode + (selected?.id ?? '') + (purchase?.id ?? '')}
        mode={editor.mode} selected={selected} purchase={purchase} busy={busy} reload={reload} onSave={onSave} onClose={close} />}
  </>;
}

function SupplyForm({ mode, selected, purchase, busy, reload, onSave, onClose }: {
  mode: 'new' | 'buy' | 'rename'; selected?: Supply; purchase?: SupplyPurchase; busy: boolean; reload?: () => void;
  onSave: (values: FormData) => Promise<string>; onClose: () => void;
}) {
  const [quantity, setQuantity] = useState(String(purchase?.quantity ?? ''));
  const [total, setTotal] = useState(String(purchase?.total ?? ''));
  const [error, setError] = useState('');
  const unitCost = Number(quantity) > 0 && total !== '' ? Number(total) / Number(quantity) : null;
  const title = mode === 'new' ? 'Novo insumo' : mode === 'rename' ? 'Editar insumo' : purchase ? 'Corrigir compra' : 'Registrar compra';
  return <CatalogDialog title={title} onClose={onClose}>
    {mode === 'buy' && <p>{selected?.name}</p>}
    <form onSubmit={submitData(async values => {
      if (busy) return;
      const message = await onSave(values);
      if (message) setError(message);
      else onClose();
    })}>
      {mode !== 'buy' && <Field label="Nome do insumo" name="name" maxLength={160} required defaultValue={selected?.name} />}
      {mode !== 'rename' && <>
        <div className="fields">
          <Numeric label="Quantidade comprada" name="quantity" min={1} max={maxSupplyQuantity} step={1}
            value={quantity} onChange={event => setQuantity(event.target.value)} />
          <Numeric label="Valor total pago (R$)" name="total" max={1e12} step={0.01}
            value={total} onChange={event => setTotal(event.target.value)} />
        </div>
        <Field label="Data da compra" name="date" type="date" defaultValue={purchase?.date ?? today()} max={today()} required />
        {unitCost !== null && <p aria-live="polite">Custo por unidade <strong>{supplyUnitMoney(unitCost)}</strong></p>}
      </>}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>{mode === 'rename' ? 'Salvar nome' : 'Salvar compra'}</Submit>
    </form>
  </CatalogDialog>;
}
