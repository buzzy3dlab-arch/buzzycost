'use client';

import { useState } from 'react';
import { Archive, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Data, Supply, SupplyPurchase } from '../data';
import { displayDate, money, number, searchKey, text, today } from '../format';
import { canDeletePurchase, deletePurchase, isFilament, latestSupplyPurchase, supplyUnit, supplyReferences, maxSupplyQuantity, maxSupplyStock, supplyPurchaseUnitCost, supplyRunningLow, supplyShoppingList,
  supplyStock, supplyUnitMoney } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';
import { filamentNames, filamentTypes, type FilamentType } from '../catalog';

type Editor = { mode: 'new'; filament?: boolean } | { mode: 'history' | 'buy' | 'rename' | 'count'; id: string; purchaseId?: string };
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

  async function archive(item: Supply) {
    if (await change({ ...item, archived: !item.archived }, item.archived ? 'Insumo reativado.' : 'Insumo arquivado.')) close();
  }

  async function remove(item: Supply) {
    const { products, openOrders } = supplyReferences(data, item.id);
    const usage = [products && `${products} ${products === 1 ? 'cotação do Catálogo usa' : 'cotações do Catálogo usam'} este insumo`,
      openOrders && `${openOrders} ${openOrders === 1 ? 'encomenda em aberto usa' : 'encomendas em aberto usam'} este insumo`].filter(Boolean);
    const message = usage.length
      ? `${usage.join(' e ')}. As cotações mantêm o custo já calculado, mas não haverá mais baixa no estoque. ` +
        'Se ainda vai usar o item, prefira Arquivar. Excluir mesmo assim?'
      : `Excluir ${item.name} e todo o histórico de compras e contagens?`;
    if (!window.confirm(message)) return;
    if (await save({ ...data, supplies: data.supplies.filter(supply => supply.id !== item.id) }, 'Insumo excluído.')) close();
  }

  async function removePurchase(item: Supply, purchaseId: string) {
    if (!window.confirm('Excluir esta compra? O estoque e o custo de referência serão recalculados.')) return;
    if (await change(deletePurchase(item, purchaseId), 'Compra excluída.')) setEditor({ mode: 'history', id: item.id });
  }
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
    const type = text(values, 'filamentType') as FilamentType | '';
    const item: Supply = selected ?? { id: crypto.randomUUID(), name, purchases: [],
      ...(editor.mode === 'new' && editor.filament ? { filamentType: type || 'pla', minimum: 300 } : {}) };
    const minimum = text(values, 'minimum');
    if (editor.mode === 'rename') return change({ ...item, name, minimum: minimum === '' ? undefined : Number(minimum),
      ...(item.filamentType && type ? { filamentType: type } : {}) }, 'Insumo atualizado.')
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
      <div className="row">
        <Button variant="primary" disabled={busy} onClick={() => setEditor({ mode: 'new', filament: true })}><Plus aria-hidden="true" /> Novo filamento</Button>
        <Button disabled={busy} onClick={() => setEditor({ mode: 'new' })}><Plus aria-hidden="true" /> Novo insumo</Button>
      </div>
    </PageTitle>
    {shopping.length > 0 && <section className="panel supplies-shopping" aria-label="Lista de compras">
      <h2>Lista de compras</h2>
      <ul>{shopping.map(({ supply, quantity, missing }) => <li key={supply.id}>
        <strong>{supply.name}</strong> · {stockUnits(quantity)} {supplyUnit(supply)} em estoque
        {supply.minimum !== undefined && <> (mínimo {stockUnits(supply.minimum)} {supplyUnit(supply)})</>} · comprar cerca de {stockUnits(missing)} {supplyUnit(supply)}
      </li>)}</ul>
      <div className="row">
        <Button size="small" onClick={() => {
          const content = ['Lista de compras · Buzzy 3D Lab',
            ...shopping.map(({ supply, missing }) => `- ${supply.name}: ${missing} ${supplyUnit(supply)}`)].join('\n');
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
            <div className="proposal-identity"><strong>{item.name}</strong>
              {item.filamentType && <Tag neutral>Filamento {filamentNames[item.filamentType]}</Tag>}{item.archived && <Tag neutral>Arquivado</Tag>}
              {supplyRunningLow(item) && <Tag>Estoque baixo</Tag>}</div>,
            <div className="proposal-identity supply-stock-quantity">
              <strong>{stockUnits(stock.quantity)} {supplyUnit(item)}</strong>
              <small>{stock.count ? `Última contagem em ${displayDate(stock.count.date)}` : 'Saldo estimado pelas compras, encomendas e vendas'}</small>
            </div>,
            <div className="proposal-identity"><strong>{latest ? isFilament(item) ? `${money(supplyPurchaseUnitCost(latest) * 1000)}/kg`
              : supplyUnitMoney(supplyPurchaseUnitCost(latest)) : '—'}</strong>
              <small>{latest ? `Compra de ${displayDate(latest.date)}` : 'Sem compras registradas'}</small></div>,
            <div className="row">
              <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'count', id: item.id })}>Conferir estoque</Button>
              <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'buy', id: item.id })}>Registrar compra</Button>
              <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'rename', id: item.id })}>
                <Pencil aria-hidden="true" /> Editar</Button>
              <Button size="small" onClick={() => setEditor({ mode: 'history', id: item.id })}>Histórico</Button>
            </div>
          ];
        }} />
    </section>
    {editor?.mode === 'history' && selected && <CatalogDialog title={`Compras de ${selected.name}`} onClose={close}>
      <div className="row supply-history">
        <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'rename', id: selected.id })}>
          <Pencil aria-hidden="true" /> Editar insumo</Button>
        <Button size="small" disabled={busy} onClick={() => {
          void change({ ...selected, archived: !selected.archived }, selected.archived ? 'Insumo reativado.' : 'Insumo arquivado.').then(saved => {
            if (saved) close();
          });
        }}>{selected.archived ? 'Reativar insumo' : 'Arquivar insumo'}</Button>
      </div>
      <Table columns={['Data', 'Quantidade', 'Valor pago', 'Ações']}
        items={[...selected.purchases].reverse().sort((a, b) => b.date.localeCompare(a.date))}
        empty="Sem compras registradas."
        cells={item => [displayDate(item.date), `${stockUnits(item.quantity)} ${supplyUnit(selected)}`, money(item.total),
          <Button size="small" disabled={busy} onClick={() => setEditor({ mode: 'buy', id: selected.id, purchaseId: item.id })}>Corrigir compra</Button>]} />
      <h3 className="supply-history">Baixas por encomendas e vendas</h3>
      <Table columns={['Data', 'Origem', 'Quantidade']}
        items={[...(selected.consumptions ?? [])].reverse()} empty="Nenhuma baixa registrada. As encomendas dão baixa ao entrar em produção, e as vendas manuais de peças do Catálogo, ao serem registradas."
        cells={item => [displayDate(item.date), item.note ?? '—',
          item.quantity > 0 ? `−${stockUnits(item.quantity)} ${supplyUnit(selected)}` : `+${stockUnits(-item.quantity)} ${supplyUnit(selected)} (devolvido)`]} />
      <h3 className="supply-history">Contagens de estoque</h3>
      <Table columns={['Data', 'Antes', 'Contado', 'Motivo']}
        items={[...(selected.stockCounts ?? [])].reverse()} empty="Nenhuma contagem física registrada."
        cells={item => [displayDate(item.date), `${stockUnits(item.previousQuantity)} ${supplyUnit(selected)}`,
          `${stockUnits(item.quantity)} ${supplyUnit(selected)}`, item.note ?? '—']} />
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
        mode={editor.mode} selected={selected} purchase={purchase} filament={editor.mode === 'new' ? Boolean(editor.filament) : isFilament(selected!)} busy={busy} reload={reload} onSave={onSave} onClose={close}
        onArchive={selected ? () => void archive(selected) : undefined} onDelete={selected ? () => void remove(selected) : undefined}
        onDeletePurchase={selected && purchase && canDeletePurchase(selected, purchase.id)
          ? () => void removePurchase(selected, purchase.id) : undefined} />}
  </>;
}

function SupplyForm({ mode, selected, purchase, filament, busy, reload, onSave, onClose, onArchive, onDelete, onDeletePurchase }: {
  mode: 'new' | 'buy' | 'rename'; selected?: Supply; purchase?: SupplyPurchase; filament: boolean; busy: boolean; reload?: () => void;
  onSave: (values: FormData) => Promise<string>; onClose: () => void;
  onArchive?: () => void; onDelete?: () => void; onDeletePurchase?: () => void;
}) {
  const [quantity, setQuantity] = useState(String(purchase?.quantity ?? (filament && mode === 'new' ? 1000 : '')));
  const [total, setTotal] = useState(String(purchase?.total ?? ''));
  const [date, setDate] = useState(purchase?.date ?? today());
  const [error, setError] = useState('');
  const unitCost = Number(quantity) > 0 && total !== '' ? Number(total) / Number(quantity) : null;
  const lastCount = selected?.stockCounts?.at(-1);
  const sameDayAsCount = mode === 'buy' && lastCount?.date === date &&
    (!purchase || (selected?.purchases.findIndex(item => item.id === purchase.id) ?? -1) >= lastCount.purchaseCount);
  const title = mode === 'new' ? filament ? 'Novo filamento' : 'Novo insumo' : mode === 'rename' ? filament ? 'Editar filamento' : 'Editar insumo'
    : purchase ? 'Corrigir compra' : 'Registrar compra';
  return <CatalogDialog title={title} onClose={onClose}>
    {mode === 'buy' && <p>{selected?.name}</p>}
    <form onSubmit={submitData(async values => {
      if (busy) return;
      const message = await onSave(values);
      if (message) setError(message);
      else onClose();
    })}>
      {mode !== 'buy' && <Field label={filament ? 'Nome do filamento' : 'Nome do insumo'} name="name" maxLength={160} required
        defaultValue={selected?.name} placeholder={filament ? 'Ex.: PLA Preto' : undefined} />}
      {mode !== 'buy' && filament && <>
        <Select label="Tipo de filamento" name="filamentType" defaultValue={selected?.filamentType ?? 'pla'}
          options={filamentTypes.map(id => ({ id, name: filamentNames[id] }))} />
        <p>Quando uma encomenda entra em produção, o peso da cotação sai deste rolo. Se tiver várias cores do mesmo tipo,
          escolha a cor na encomenda; sem escolha, sai do primeiro rolo do tipo.</p>
      </>}
      {mode === 'rename' && <>
        <Numeric label={filament ? 'Estoque mínimo em gramas (opcional)' : 'Estoque mínimo (opcional)'} name="minimum"
          value={selected?.minimum ?? ''} step={1} max={maxSupplyStock} required={false} />
        <p>Abaixo desse saldo, {filament ? 'o filamento' : 'o insumo'} entra na lista de compras.</p>
      </>}
      {mode !== 'rename' && <>
        <div className="fields">
          <Numeric label={filament ? 'Peso comprado (g)' : 'Quantidade comprada'} name="quantity" min={1} max={maxSupplyQuantity} step={1}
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
        {filament && mode === 'new' && <p>Um rolo de 1 kg tem 1000 g. O estoque mínimo começa em 300 g e pode ser mudado em Editar.</p>}
        {unitCost !== null && <p aria-live="polite">{filament ? <>Custo por kg <strong>{money(unitCost * 1000)}</strong></>
          : <>Custo por unidade <strong>{supplyUnitMoney(unitCost)}</strong></>}</p>}
      </>}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>{mode === 'rename' ? 'Salvar insumo' : 'Salvar compra'}</Submit>
    </form>
    {mode === 'rename' && selected && <div className="danger-zone">
      <p>{selected.archived ? 'Reative para usar de novo na Calculadora.'
        : 'Arquive para tirar o item da Calculadora e da lista de compras sem perder o histórico.'}</p>
      <div className="row">
        <Button size="small" disabled={busy} onClick={onArchive}><Archive aria-hidden="true" />
          {selected.archived ? 'Reativar insumo' : 'Arquivar insumo'}</Button>
        <Button size="small" className="danger" disabled={busy} onClick={onDelete}><Trash2 aria-hidden="true" /> Excluir insumo</Button>
      </div>
    </div>}
    {mode === 'buy' && purchase && <div className="danger-zone">
      {onDeletePurchase
        ? <Button size="small" className="danger" disabled={busy} onClick={onDeletePurchase}><Trash2 aria-hidden="true" /> Excluir compra</Button>
        : <p>Esta compra já entrou numa contagem de estoque. Corrija os valores em vez de excluir.</p>}
    </div>}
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
    <p>{stock.count ? 'Saldo atual' : 'Saldo estimado pelas compras'} <strong>{stockUnits(stock.quantity)} {supplyUnit(selected)}</strong></p>
    <form onSubmit={submitData(async values => {
      if (busy || !valid) return;
      setFailed(false);
      if (await onSave(quantity, text(values, 'note') || undefined)) onClose();
      else setFailed(true);
    })}>
      {stock.quantity < 0 && <p className="order-profit-notice">O saldo ficou negativo: as encomendas usaram mais do que o estoque registrado.</p>}
      <Numeric label={isFilament(selected) ? 'Peso que sobrou (g)' : 'Quantidade contada'} name="stockQuantity" max={maxSupplyStock} step={1} value={value}
        onChange={event => setValue(event.target.value)} />
      <Field label="Motivo (opcional)" name="note" maxLength={160} placeholder="Ex.: consumo, perda ou conferência" />
      {valid && <p aria-live="polite">Ajuste no saldo <strong>{delta > 0 ? '+' : ''}{stockUnits(delta)} {supplyUnit(selected)}</strong></p>}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : failed && <p className="status error" role="alert">Não foi possível salvar a contagem. Tente novamente.</p>}
      <Submit busy={busy || !valid}>Salvar contagem</Submit>
    </form>
  </CatalogDialog>;
}
