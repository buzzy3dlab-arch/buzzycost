'use client';

import { useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import type { Data, Supply, SupplyPurchase } from '../data';
import { displayDate, money, number, searchKey, text, today } from '../format';
import { latestSupplyPurchase, maxSupplyQuantity, maxSupplyStock, supplyPurchaseUnitCost, supplyRunningLow, supplyShoppingList,
  supplyStock, supplyUnitMoney } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Submit, submitData } from './ui/form';

type Editor = { mode: 'new' } | { mode: 'history' | 'buy' | 'rename' | 'count'; id: string; purchaseId?: string };
const stockUnits = new Intl.NumberFormat('pt-BR').format;

export function Supplies({ data, busy, save, reload }: { data: Data; busy: boolean; save: Save; reload?: () => void }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [onlyPending, setOnlyPending] = useState(false);
  const [listCopied, setListCopied] = useState('');
  const shopping = supplyShoppingList(data.supplies);
  const pending = data.supplies.filter(item => !item.archived && !item.stockCounts?.length);
  const shown = onlyPending ? pending : data.supplies;
  const selected = editor?.mode !== 'new' && editor ? data.supplies.find(item => item.id === editor.id) : undefined;
  const purchase = editor?.mode === 'buy' ? selected?.purchases.find(entry => entry.id === editor.purchaseId) : undefined;
  const close = () => setEditor(null);
  const change = (item: Supply, message: string) => save({
    ...data, supplies: data.supplies.some(supply => supply.id === item.id)
      ? data.supplies.map(supply => supply.id === item.id ? item : supply)
      : [...data.supplies, item]
  }, message);

  function onSave(values: FormData) {
    if (busy || !editor || editor.mode === 'history' || editor.mode === 'count') return Promise.resolve('');
    const name = editor.mode === 'buy' ? selected?.name : text(values, 'name');
    if (!name) return Promise.resolve('Informe o nome do insumo.');
    if (editor.mode !== 'buy' && data.supplies.some(item => item.id !== selected?.id && searchKey(item.name) === searchKey(name))) {
      return Promise.resolve('Já existe um insumo com esse nome.');
    }
    const item = selected ?? { id: crypto.randomUUID(), name, purchases: [] };
    const minimum = text(values, 'minimum');
    if (editor.mode === 'rename') return change({ ...item, name, minimum: minimum === '' ? undefined : Number(minimum) }, 'Insumo atualizado.')
      .then(saved => saved ? '' : 'Não foi possível salvar o insumo.');
    const date = text(values, 'date');
    const count = item.stockCounts?.at(-1);
    const entry: SupplyPurchase = {
      id: purchase?.id ?? crypto.randomUUID(), date,
      includedInCountId: count?.date === date ? (values.has('includedInCount') ? count.id : undefined) : purchase?.includedInCountId,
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
    {shopping.length > 0 && <section className="panel supplies-shopping" aria-label="Lista de compras">
      <h2>Lista de compras</h2>
      <ul>{shopping.map(({ supply, quantity, missing }) => <li key={supply.id}>
        <strong>{supply.name}</strong> · {stockUnits(quantity)} un. em estoque
        {supply.minimum !== undefined && <> (mínimo {stockUnits(supply.minimum)})</>} · comprar cerca de {stockUnits(missing)} un.
      </li>)}</ul>
      <div className="row">
        <Button size="small" onClick={() => {
          const content = ['Lista de compras · Buzzy 3D Lab',
            ...shopping.map(({ supply, missing }) => `- ${supply.name}: ${missing} un.`)].join('\n');
          void navigator.clipboard.writeText(content).then(() => setListCopied('Lista copiada.'),
            () => setListCopied('Não foi possível copiar. Selecione o texto da lista.'));
        }}><Copy aria-hidden="true" /> Copiar lista</Button>
        <span role="status">{listCopied}</span>
      </div>
    </section>}
    <section className="panel supplies-panel" aria-label="Cadastro de insumos">
      {data.supplies.length > 0 && <label className="check">
        <input type="checkbox" checked={onlyPending} onChange={event => setOnlyPending(event.target.checked)} />
        Mostrar só os sem contagem física ({pending.length})
      </label>}
      <Table cardsOnMobile columns={['Insumo', 'Em estoque', 'Custo unitário', 'Ações']}
        items={shown} filter={String(onlyPending)}
        empty={onlyPending ? 'Todos os insumos ativos têm uma contagem física.' : 'Cadastre sua primeira compra de insumos para usar na Calculadora.'}
        cells={item => {
          const latest = latestSupplyPurchase(item);
          const stock = supplyStock(item);
          return [
            <div className="proposal-identity"><strong>{item.name}</strong>{item.archived && <Tag neutral>Arquivado</Tag>}
              {supplyRunningLow(item) && <Tag>Estoque baixo</Tag>}</div>,
            <div className="proposal-identity supply-stock-quantity">
              <strong>{stockUnits(stock.quantity)} un.</strong>
              <small>{stock.count ? `Última contagem em ${displayDate(stock.count.date)}` : 'Saldo estimado pelas compras, encomendas e vendas'}</small>
            </div>,
            <div className="proposal-identity"><strong>{latest ? supplyUnitMoney(supplyPurchaseUnitCost(latest)) : '—'}</strong>
              <small>{latest ? `Compra de ${displayDate(latest.date)}` : 'Sem compras registradas'}</small></div>,
            <div className="row">
              <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'count', id: item.id })}>Conferir estoque</Button>
              <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'buy', id: item.id })}>Registrar compra</Button>
              <Button size="small" onClick={() => setEditor({ mode: 'history', id: item.id })}>Histórico</Button>
            </div>
          ];
        }} />
    </section>
    {editor?.mode === 'history' && selected && <CatalogDialog title={`Compras de ${selected.name}`} onClose={close}>
      <div className="row supply-history">
        <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'rename', id: selected.id })}>Editar nome e mínimo</Button>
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
      <h3 className="supply-history">Baixas por encomendas e vendas</h3>
      <Table columns={['Data', 'Origem', 'Quantidade']}
        items={[...(selected.consumptions ?? [])].reverse()} empty="Nenhuma baixa registrada. As encomendas dão baixa ao entrar em produção, e as vendas manuais de peças do Catálogo, ao serem registradas."
        cells={item => [displayDate(item.date), item.note ?? '—',
          item.quantity > 0 ? `−${stockUnits(item.quantity)} un.` : `+${stockUnits(-item.quantity)} un. (devolvido)`]} />
      <h3 className="supply-history">Contagens de estoque</h3>
      <Table columns={['Data', 'Antes', 'Contado', 'Motivo']}
        items={[...(selected.stockCounts ?? [])].reverse()} empty="Nenhuma contagem física registrada."
        cells={item => [displayDate(item.date), `${stockUnits(item.previousQuantity)} un.`,
          `${stockUnits(item.quantity)} un.`, item.note ?? '—']} />
    </CatalogDialog>}
    {editor?.mode === 'count' && selected && <SupplyCountForm selected={selected} busy={busy} reload={reload} onClose={close}
      onSave={(quantity, note) => change({
        ...selected, stockCounts: [...(selected.stockCounts ?? []), {
          id: crypto.randomUUID(), date: today(), quantity, previousQuantity: supplyStock(selected).quantity,
          purchaseCount: selected.purchases.length, consumptionCount: selected.consumptions?.length ?? 0, note
        }]
      }, 'Contagem salva. Estoque atualizado.')} />}
    {editor && editor.mode !== 'history' && editor.mode !== 'count' && (editor.mode === 'new' || selected) &&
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
  const [date, setDate] = useState(purchase?.date ?? today());
  const [error, setError] = useState('');
  const unitCost = Number(quantity) > 0 && total !== '' ? Number(total) / Number(quantity) : null;
  const lastCount = selected?.stockCounts?.at(-1);
  const sameDayAsCount = mode === 'buy' && lastCount?.date === date &&
    (!purchase || (selected?.purchases.findIndex(item => item.id === purchase.id) ?? -1) >= lastCount.purchaseCount);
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
      {mode === 'rename' && <>
        <Numeric label="Estoque mínimo (opcional)" name="minimum" value={selected?.minimum ?? ''} step={1} max={maxSupplyStock}
          required={false} />
        <p>Abaixo desse saldo, o insumo entra na lista de compras.</p>
      </>}
      {mode !== 'rename' && <>
        <div className="fields">
          <Numeric label="Quantidade comprada" name="quantity" min={1} max={maxSupplyQuantity} step={1}
            value={quantity} onChange={event => setQuantity(event.target.value)} />
          <Numeric label="Valor total pago (R$)" name="total" max={1e12} step={0.01}
            value={total} onChange={event => setTotal(event.target.value)} />
        </div>
        <Field label="Data da compra" name="date" type="date" value={date} onChange={event => setDate(event.target.value)}
          max={today()} required />
        {sameDayAsCount && <label className="check">
          <input type="checkbox" name="includedInCount" defaultChecked={purchase?.includedInCountId === lastCount.id} />
          Esta compra já estava incluída na última contagem
        </label>}
        {unitCost !== null && <p aria-live="polite">Custo por unidade <strong>{supplyUnitMoney(unitCost)}</strong></p>}
      </>}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>{mode === 'rename' ? 'Salvar insumo' : 'Salvar compra'}</Submit>
    </form>
  </CatalogDialog>;
}

function SupplyCountForm({ selected, busy, reload, onSave, onClose }: {
  selected: Supply; busy: boolean; reload?: () => void; onSave: (quantity: number, note?: string) => Promise<boolean>; onClose: () => void;
}) {
  const stock = supplyStock(selected);
  const [value, setValue] = useState('');
  const [failed, setFailed] = useState(false);
  const quantity = Number(value);
  const valid = value !== '' && Number.isSafeInteger(quantity) && quantity >= 0 && quantity <= maxSupplyStock;
  const delta = quantity - stock.quantity;

  return <CatalogDialog title={`Conferir estoque · ${selected.name}`} onClose={onClose}>
    <p>{stock.count ? 'Saldo atual' : 'Saldo estimado pelas compras'} <strong>{stockUnits(stock.quantity)} un.</strong></p>
    <form onSubmit={submitData(async values => {
      if (busy || !valid) return;
      setFailed(false);
      if (await onSave(quantity, text(values, 'note') || undefined)) onClose();
      else setFailed(true);
    })}>
      {stock.quantity < 0 && <p className="order-profit-notice">O saldo ficou negativo: as encomendas usaram mais do que o estoque registrado.</p>}
      <Numeric label="Quantidade contada" name="stockQuantity" max={maxSupplyStock} step={1} value={value}
        onChange={event => setValue(event.target.value)} />
      <Field label="Motivo (opcional)" name="note" maxLength={160} placeholder="Ex.: consumo, perda ou conferência" />
      {valid && <p aria-live="polite">Ajuste no saldo <strong>{delta > 0 ? '+' : ''}{stockUnits(delta)} un.</strong></p>}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : failed && <p className="status error" role="alert">Não foi possível salvar a contagem. Tente novamente.</p>}
      <Submit busy={busy || !valid}>Salvar contagem</Submit>
    </form>
  </CatalogDialog>;
}
