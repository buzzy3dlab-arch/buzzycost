'use client';

import { useMemo, useState } from 'react';
import { Archive, Copy, Pencil, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import type { Data, Supply, SupplyPurchase } from '../data';
import { displayDate, money, number, searchKey, text, today } from '../format';
import { canDeletePurchase, deletePurchase, filamentGroups, filamentSummary, fixPurchase, isFilament, latestSupplyPurchase, maxSupplyQuantity, maxSupplyStock,
  reservedSupplies, rollWeight, supplyForecast, supplyPurchaseUnitCost, supplyReferences, supplyRunningLow, supplyRunningOut, supplyShoppingList,
  supplyStock, supplyUnit, supplyUnitMoney } from '../supplies';
import type { Save, Undoable } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { filamentNames, type FilamentType } from '../catalog';
import { CardTools, FilamentForm, RollCard, StockPace, WeighForm, type BuySeed, type FilamentValues } from './filaments';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Numeric, Submit, submitData } from './ui/form';

type Tab = 'filament' | 'other';
type Editor = { mode: 'new'; filament?: boolean }
  | { mode: 'history' | 'buy' | 'rename' | 'count'; id: string; purchaseId?: string; seed?: BuySeed };
const stockUnits = new Intl.NumberFormat('pt-BR').format;
const kilos = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format;
/** What to buy: whole rolls for filament, units for the rest. */
function toBuy(supply: Supply, missing: number) {
  if (!isFilament(supply)) return `${stockUnits(missing)} un.`;
  const rolls = Math.max(1, Math.ceil(missing / rollWeight(supply)));
  return rolls === 1 ? '1 rolo' : `${rolls} rolos`;
}

export function Supplies({ data, busy, save, reload }: { data: Data; busy: boolean; save: Save; reload?: () => void }) {
  const filaments = data.supplies.filter(isFilament);
  const others = data.supplies.filter(item => !isFilament(item));
  const [tab, setTab] = useState<Tab>(() => (!filaments.length && others.length) ||
    (others.some(supplyRunningLow) && !filaments.some(supplyRunningLow)) ? 'other' : 'filament');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [onlyPending, setOnlyPending] = useState(false);
  const [typeFilter, setTypeFilter] = useState<FilamentType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [listCopied, setListCopied] = useState('');
  const shopping = supplyShoppingList(data.supplies).filter(({ supply }) => isFilament(supply) === (tab === 'filament'));
  const day = today();
  const reserved = useMemo(() => reservedSupplies(data.orders, data.supplies), [data.orders, data.supplies]);
  const soon = supplyRunningOut(data.supplies, day, reserved).filter(({ supply }) => isFilament(supply) === (tab === 'filament'));
  const forecast = (item: Supply) => ({ reserved: reserved.get(item.id) ?? 0, forecast: supplyForecast(item, day, reserved.get(item.id) ?? 0) });
  const summary = filamentSummary(data.supplies);
  // Every word must match the name or the type, so "preto petg" finds PETG Preto and "velvet" finds every Velvet color.
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  const matches = (item: Supply) => {
    const key = searchKey(`${item.name} ${item.filamentType ? filamentNames[item.filamentType] : ''}`);
    return words.every(word => key.includes(word));
  };
  const all = tab === 'filament' ? filaments : others;
  const list = words.length ? all.filter(matches) : all;
  const active = list.filter(item => !item.archived);
  const archived = list.filter(item => item.archived);
  const pending = active.filter(item => !item.stockCounts?.length);
  const shown = tab === 'other' && onlyPending ? pending : active;
  const groups = filamentGroups(tab === 'filament' ? active : []);
  const shownType = groups.length > 1 && groups.some(group => group.type === typeFilter) ? typeFilter : 'all';
  const lowCount = (items: Supply[]) => items.filter(supplyRunningLow).length;
  const selected = editor?.mode !== 'new' && editor ? data.supplies.find(item => item.id === editor.id) : undefined;
  const purchase = editor?.mode === 'buy' ? selected?.purchases.find(entry => entry.id === editor.purchaseId) : undefined;
  const close = () => setEditor(null);
  const open = (mode: 'history' | 'buy' | 'rename' | 'count', item: Supply) => setEditor({ mode, id: item.id });

  const change = (item: Supply, message: string, options?: Undoable) => save({
    ...data, supplies: data.supplies.some(supply => supply.id === item.id)
      ? data.supplies.map(supply => supply.id === item.id ? item : supply)
      : [...data.supplies, item]
  }, message, undefined, options);

  async function archive(item: Supply) {
    const noun = isFilament(item) ? 'Filamento' : 'Insumo';
    if (await change({ ...item, archived: !item.archived }, item.archived ? `${noun} reativado.` : `${noun} arquivado.`)) close();
  }

  async function remove(item: Supply) {
    const { products, openOrders } = supplyReferences(data, item.id);
    const filament = isFilament(item);
    const what = filament ? 'este filamento' : 'este insumo';
    const left = Math.round(supplyStock(item).quantity);
    const usage = [products && `${products} ${products === 1 ? 'peça do Catálogo usa' : 'peças do Catálogo usam'} ${what}`,
      openOrders && `${openOrders} ${openOrders === 1 ? 'encomenda em aberto usa' : 'encomendas em aberto usam'} ${what}`].filter(Boolean);
    const effect = !usage.length ? '' : filament
      ? 'As cotações mantêm o custo já calculado; ao imprimir, a baixa vai para o outro filamento do mesmo tipo ou o app pergunta a cor. '
      : 'As cotações mantêm o custo já calculado, mas não haverá mais baixa no estoque. ';
    const stock = left > 0 ? `Ainda há ${stockUnits(left)} ${supplyUnit(item)} em estoque. ` : '';
    const message = usage.length || stock
      ? `${usage.length ? `${usage.join(' e ')}. ` : ''}${effect}${stock}` +
        `Se acabou ou não vai recomprar, prefira Arquivar: o histórico fica salvo e nada muda nas cotações. Excluir ${item.name} mesmo assim?`
      : `Excluir ${item.name} e todo o histórico de compras e ${filament ? 'pesagens' : 'contagens'}?`;
    if (!window.confirm(message)) return;
    if (await save({ ...data, supplies: data.supplies.filter(supply => supply.id !== item.id) }, `${item.name} excluído.`, undefined,
      { undoable: true })) close();
  }

  async function removePurchase(item: Supply, purchaseId: string) {
    if (await change(deletePurchase(item, purchaseId), 'Compra excluída. Estoque e custo recalculados.', { undoable: true })) {
      setEditor({ mode: 'history', id: item.id });
    }
  }

  const nameTaken = (name: string, id?: string) => data.supplies.some(item => item.id !== id && searchKey(item.name) === searchKey(name));

  async function saveFilament({ item, message }: FilamentValues) {
    if (busy) return '';
    if (nameTaken(item.name, item.id)) return 'Já existe um insumo com esse nome.';
    return await change(item, message) ? '' : 'Não foi possível salvar o filamento.';
  }

  function onSave(values: FormData) {
    if (busy || !editor || editor.mode === 'history' || editor.mode === 'count') return Promise.resolve('');
    const name = editor.mode === 'buy' ? selected?.name : text(values, 'name');
    if (!name) return Promise.resolve('Informe o nome do insumo.');
    if (editor.mode !== 'buy' && nameTaken(name, selected?.id)) return Promise.resolve('Já existe um insumo com esse nome.');
    const item: Supply = selected ?? { id: crypto.randomUUID(), name, purchases: [] };
    const minimum = text(values, 'minimum');
    if (editor.mode === 'rename') {
      const latest = latestSupplyPurchase(item);
      const fixed = latest && values.has('lastQuantity') ? { quantity: number(values, 'lastQuantity'), total: number(values, 'lastTotal'),
        date: text(values, 'lastDate') } : undefined;
      const renamed = { ...item, name, minimum: minimum === '' ? undefined : Number(minimum) };
      return change(fixed && (fixed.quantity !== latest!.quantity || fixed.total !== latest!.total || fixed.date !== latest!.date)
        ? fixPurchase(renamed, latest!.id, fixed) : renamed, 'Insumo atualizado.')
        .then(saved => saved ? '' : 'Não foi possível salvar o insumo.');
    }
    const date = text(values, 'date');
    const count = item.stockCounts?.at(-1);
    const rolls = values.has('rolls') ? number(values, 'rolls') : 0;
    const entry: SupplyPurchase = {
      id: purchase?.id ?? crypto.randomUUID(), date,
      // On or before the last count, the form asks whether these units were already counted; unchecked, they add to it.
      ...(count && date <= count.date && (!purchase || item.purchases.indexOf(purchase) >= count.purchaseCount)
        ? values.has('includedInCount') ? { includedInCountId: count.id } : date < count.date ? { addedAfterCountId: count.id } : {}
        : purchase ? { includedInCountId: purchase.includedInCountId, addedAfterCountId: purchase.addedAfterCountId } : {}),
      total: rolls ? Math.round(rolls * number(values, 'rollPrice') * 100) / 100 : number(values, 'total'),
      quantity: rolls ? rolls * number(values, 'rollWeight') : number(values, 'quantity')
    };
    const purchases = purchase ? item.purchases.map(record => record.id === purchase.id ? entry : record) : [...item.purchases, entry];
    // Buying an archived item again brings it back.
    return change({ ...item, purchases, ...(rolls ? { rollWeight: number(values, 'rollWeight') } : {}), ...(item.archived ? { archived: undefined } : {}) },
      (purchase ? 'Compra atualizada.' : rolls ? `${rolls === 1 ? 'Rolo registrado' : `${rolls} rolos registrados`} em ${item.name}.` : 'Compra registrada.')
        + (item.archived && !purchase ? ' Reativado.' : ''))
      .then(saved => saved ? '' : 'Não foi possível salvar a compra.');
  }

  const saveCount = (item: Supply, quantity: number, note?: string, extra: Partial<Supply> = {}) => change({
    ...item, ...extra, stockCounts: [...(item.stockCounts ?? []), {
      id: crypto.randomUUID(), date: today(), quantity, previousQuantity: Math.max(0, supplyStock(item).quantity),
      purchaseCount: item.purchases.length, consumptionCount: item.consumptions?.length ?? 0, note
    }]
  }, isFilament(item) ? 'Peso salvo. Estoque atualizado.' : 'Contagem salva. Estoque atualizado.');

  const cards = (items: Supply[]) => items.map(item => isFilament(item)
    ? <RollCard key={item.id} supply={item} busy={busy} {...forecast(item)} onWeigh={() => open('count', item)} onBuy={() => open('buy', item)}
      onEdit={() => open('rename', item)} onHistory={() => open('history', item)} />
    : <SupplyCard key={item.id} supply={item} busy={busy} {...forecast(item)} onCount={() => open('count', item)} onBuy={() => open('buy', item)}
      onEdit={() => open('rename', item)} onHistory={() => open('history', item)} />);

  return <>
    <PageTitle title="Insumos" description="Filamentos em gramas e os demais insumos por unidade, com lista de compras.">
      <Button variant="primary" disabled={busy} onClick={() => setEditor({ mode: 'new', filament: tab === 'filament' })}>
        <Plus aria-hidden="true" /> {tab === 'filament' ? 'Novo filamento' : 'Novo insumo'}</Button>
    </PageTitle>
    <div className="supply-tabs" role="tablist" aria-label="Tipo de insumo">
      {([['filament', 'Filamentos', filaments], ['other', 'Outros insumos', others]] as const).map(([id, label, items]) =>
        <button key={id} type="button" role="tab" id={`supply-tab-${id}`} aria-controls="supply-tab-panel" aria-selected={tab === id}
          onClick={() => { setTab(id); setOnlyPending(false); setQuery(''); }}>
          {label} <span className="supply-tab-count">{items.filter(item => !item.archived).length}</span>
          {lowCount(items) > 0 && <span className="supply-tab-low" title={`${lowCount(items)} acabando`}>
            <span className="sr-only">, {lowCount(items)} acabando</span></span>}
        </button>)}
    </div>
    {(shopping.length > 0 || soon.length > 0) && <section className="panel supplies-shopping" aria-label="Lista de compras">
      <h2>Lista de compras</h2>
      <ul>{shopping.map(({ supply, quantity, missing }) => <li key={supply.id}>
        <strong>{supply.name}</strong> · {stockUnits(quantity)} {supplyUnit(supply)} em estoque
        {supply.minimum !== undefined && <> (mínimo {stockUnits(supply.minimum)} {supplyUnit(supply)})</>} · comprar {toBuy(supply, missing)}
      </li>)}</ul>
      {soon.length > 0 && <>
        <h3>Vai acabar logo</h3>
        <ul>{soon.map(({ supply, free, reserved: held, days, missing }) => <li key={supply.id}>
          <strong>{supply.name}</strong> · {held > 0 ? `${stockUnits(held)} ${supplyUnit(supply)} reservados para a fila, ${free < 0
            ? `faltam ${stockUnits(-free)}` : `ficam ${stockUnits(free)}`}`
            : `${stockUnits(free)} ${supplyUnit(supply)} em estoque`}
          {days !== undefined && days <= 7 && ` · acaba em ${days <= 1 ? 'até 1 dia' : `~${days} dias`} no ritmo atual`} · comprar {toBuy(supply, missing)}
        </li>)}</ul>
      </>}
      <div className="row">
        <Button size="small" onClick={() => {
          const content = ['Lista de compras · Buzzy 3D Lab',
            ...[...shopping, ...soon].map(({ supply, missing }) => `- ${supply.name}: ${toBuy(supply, missing)}`)].join('\n');
          void navigator.clipboard.writeText(content).then(() => setListCopied('Lista copiada.'),
            () => setListCopied('Não foi possível copiar. Selecione o texto da lista.'));
        }}><Copy aria-hidden="true" /> Copiar lista</Button>
        <span role="status">{listCopied}</span>
      </div>
    </section>}
    <section className="panel supplies-panel" id="supply-tab-panel" role="tabpanel" aria-labelledby={`supply-tab-${tab}`}>
      {tab === 'filament' ? <>
        {summary.lines > 0 && <div className="filament-summary">
          <div><strong>{kilos(summary.grams / 1000)} kg</strong><small>em estoque</small></div>
          <div><strong>{summary.lines}</strong><small>{summary.lines === 1 ? 'filamento' : 'filamentos'}</small></div>
          <div><strong>{money(summary.value)}</strong><small>pago pelo que sobrou</small></div>
        </div>}
        {!active.length && !words.length && <div className="supply-empty">
          <p>Cadastre cada cor de filamento. Para um rolo aberto, pese na balança: o sistema desconta o carretel vazio e guarda o que sobrou.</p>
          <Button variant="primary" disabled={busy} onClick={() => setEditor({ mode: 'new', filament: true })}>
            <Plus aria-hidden="true" /> Cadastrar filamento</Button>
        </div>}
      </> : <>
        {pending.length > 0 && <label className="check">
          <input type="checkbox" checked={onlyPending} onChange={event => setOnlyPending(event.target.checked)} />
          Mostrar só os sem contagem física ({pending.length})
        </label>}
        {!active.length && !words.length && <div className="supply-empty">
          <p>Argolas, ímãs, embalagens, tinta: cadastre a compra e informe na Calculadora quanto usa por peça ou por lote.</p>
          <Button variant="primary" disabled={busy} onClick={() => setEditor({ mode: 'new' })}><Plus aria-hidden="true" /> Cadastrar insumo</Button>
        </div>}
      </>}
      {all.length >= 6 && <div className="catalog-search supply-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label={tab === 'filament' ? 'Buscar cor' : 'Buscar insumo'} value={query}
          placeholder={tab === 'filament' ? 'Buscar cor… (ex.: preto, velvet, petg)' : 'Buscar insumo…'}
          onChange={event => setQuery(event.target.value)} />
      </div>}
      {words.length > 0 && !list.length && <p className="empty">Nenhum {tab === 'filament' ? 'filamento' : 'insumo'} com “{query.trim()}”.
        {' '}<button type="button" className="link-button" onClick={() => setQuery('')}>Limpar busca</button></p>}
      {tab === 'filament' && groups.length > 1 && <div className="type-filter" role="group" aria-label="Mostrar filamentos do tipo">
        {([['all', 'Todos'], ...groups.map(group => [group.type, filamentNames[group.type]])] as [FilamentType | 'all', string][])
          .map(([id, label]) => <button key={id} type="button" aria-pressed={shownType === id} onClick={() => setTypeFilter(id)}>{label}</button>)}
      </div>}
      {tab === 'filament' ? groups.filter(group => shownType === 'all' || group.type === shownType).map(group =>
        <section key={group.type} className="type-group" aria-labelledby={`type-${group.type}`}>
          <h2 id={`type-${group.type}`}>{filamentNames[group.type]}
            <small>{group.items.length} {group.items.length === 1 ? 'filamento' : 'filamentos'} · {kilos(group.grams / 1000)} kg
              {group.low > 0 && <> · <span className="type-group-low">{group.low} acabando</span></>}</small></h2>
          <div className="supply-grid">{cards(group.items)}</div>
        </section>)
        : shown.length > 0 && <div className="supply-grid">{cards(shown)}</div>}
      {onlyPending && !shown.length && <p>Todos os insumos ativos têm uma contagem física.</p>}
      {archived.length > 0 && <details className="supply-archived">
        <summary>Arquivados ({archived.length})</summary>
        <div className="supply-grid">{cards(archived)}</div>
      </details>}
    </section>
    {editor?.mode === 'history' && selected && <CatalogDialog title={`Histórico · ${selected.name}`} onClose={close}>
      <div className="row supply-history">
        <Button size="small" disabled={busy} onClick={() => open('rename', selected)}>
          <Pencil aria-hidden="true" /> {isFilament(selected) ? 'Editar filamento' : 'Editar insumo'}</Button>
        <Button size="small" disabled={busy} onClick={() => void archive(selected)}>
          {selected.archived ? (isFilament(selected) ? 'Reativar filamento' : 'Reativar insumo')
            : isFilament(selected) ? 'Arquivar filamento' : 'Arquivar insumo'}</Button>
      </div>
      <h3 className="supply-history">Compras</h3>
      <Table columns={['Data', 'Quantidade', 'Valor pago', 'Ações']}
        items={[...selected.purchases].reverse().sort((a, b) => b.date.localeCompare(a.date))}
        empty="Sem compras registradas."
        cells={item => [displayDate(item.date), `${stockUnits(item.quantity)} ${supplyUnit(selected)}`, money(item.total),
          <Button size="small" disabled={busy} aria-label={`Corrigir compra de ${displayDate(item.date)}`}
          onClick={() => setEditor({ mode: 'buy', id: selected.id, purchaseId: item.id })}>Corrigir</Button>]} />
      <h3 className="supply-history">Baixas por encomendas e vendas</h3>
      <Table columns={['Data', 'Origem', 'Quantidade']}
        items={[...(selected.consumptions ?? [])].reverse()} empty="Nenhuma baixa registrada. As encomendas dão baixa ao entrar em produção, e as vendas manuais de peças do Catálogo, ao serem registradas."
        cells={item => [displayDate(item.date), item.note ?? '—',
          item.quantity > 0 ? `−${stockUnits(item.quantity)} ${supplyUnit(selected)}` : `+${stockUnits(-item.quantity)} ${supplyUnit(selected)} (devolvido)`]} />
      <h3 className="supply-history">{isFilament(selected) ? 'Pesagens' : 'Contagens de estoque'}</h3>
      <Table columns={['Data', 'Antes', isFilament(selected) ? 'Pesado' : 'Contado', 'Motivo']}
        items={[...(selected.stockCounts ?? [])].reverse()} empty={isFilament(selected) ? 'Nenhuma pesagem registrada.' : 'Nenhuma contagem física registrada.'}
        cells={item => [displayDate(item.date), `${stockUnits(item.previousQuantity)} ${supplyUnit(selected)}`,
          `${stockUnits(item.quantity)} ${supplyUnit(selected)}`, item.note ?? '—']} />
    </CatalogDialog>}
    {editor?.mode === 'count' && selected && (isFilament(selected)
      ? <WeighForm supply={selected} busy={busy} reload={reload} onClose={close}
        onSave={(grams, note, spoolWeight) => saveCount(selected, grams, note, { spoolWeight })} />
      : <SupplyCountForm selected={selected} busy={busy} reload={reload} onClose={close}
        onSave={(quantity, note) => saveCount(selected, quantity, note)} />)}
    {editor && (editor.mode === 'new' ? editor.filament : editor.mode === 'rename' && selected && isFilament(selected)) &&
      <FilamentForm key={selected?.id ?? 'new'} supply={selected} existing={data.supplies} busy={busy} reload={reload} onSave={saveFilament}
        onClose={close} onUseExisting={(item, mode, seed) => setEditor({ mode, id: item.id, ...(mode === 'buy' ? { seed } : {}) })}
        onArchive={selected ? () => void archive(selected) : undefined} onDelete={selected ? () => void remove(selected) : undefined} />}
    {editor && editor.mode !== 'history' && editor.mode !== 'count' &&
      (editor.mode === 'new' ? !editor.filament : selected && (editor.mode === 'buy' || !isFilament(selected))) &&
      <SupplyForm key={editor.mode + (selected?.id ?? '') + (purchase?.id ?? '')}
        mode={editor.mode} selected={selected} purchase={purchase} seed={editor.mode === 'buy' ? editor.seed : undefined}
        busy={busy} reload={reload} onSave={onSave} onClose={close}
        onArchive={selected ? () => void archive(selected) : undefined} onDelete={selected ? () => void remove(selected) : undefined}
        onDeletePurchase={selected && purchase && canDeletePurchase(selected, purchase.id)
          ? () => void removePurchase(selected, purchase.id) : undefined} />}
  </>;
}

function SupplyCard({ supply, busy, reserved, forecast, onCount, onBuy, onEdit, onHistory }: {
  supply: Supply; busy: boolean; reserved: number; forecast: ReturnType<typeof supplyForecast>;
  onCount: () => void; onBuy: () => void; onEdit: () => void; onHistory: () => void;
}) {
  const stock = supplyStock(supply);
  const latest = latestSupplyPurchase(supply);
  const low = supplyRunningLow(supply);
  return <article className="supply-card" data-low={low || undefined}>
    <div className="supply-card-head">
      <strong>{supply.name}</strong>
      <CardTools name={supply.name} busy={busy} onEdit={onEdit} onHistory={onHistory} />
    </div>
    <p className="supply-amount"><strong>{stockUnits(stock.quantity)} un.</strong>
      {supply.minimum !== undefined && <span>mínimo {stockUnits(supply.minimum)}</span>}
      {supply.archived ? <Tag neutral>Arquivado</Tag> : low ? <Tag>Acabando</Tag> : !stock.count && <Tag neutral>Sem contagem</Tag>}</p>
    <small>{latest ? `${supplyUnitMoney(supplyPurchaseUnitCost(latest))} por unidade · compra de ${displayDate(latest.date)}` : 'Sem compras registradas'}</small>
    {!supply.archived && <StockPace unit="un." stock={supplyStock(supply).quantity} reserved={reserved} forecast={forecast} />}
    <div className="supply-card-actions">
      <Button size="small" disabled={busy} onClick={onCount}>Contar</Button>
      <Button size="small" disabled={busy} onClick={onBuy}><ShoppingCart aria-hidden="true" /> Comprar</Button>
    </div>
  </article>;
}

function SupplyForm({ mode, selected, purchase, seed, busy, reload, onSave, onClose, onArchive, onDelete, onDeletePurchase }: {
  mode: 'new' | 'buy' | 'rename'; selected?: Supply; purchase?: SupplyPurchase; seed?: BuySeed; busy: boolean; reload?: () => void;
  onSave: (values: FormData) => Promise<string>; onClose: () => void;
  onArchive?: () => void; onDelete?: () => void; onDeletePurchase?: () => void;
}) {
  const filament = Boolean(selected && isFilament(selected));
  const rollsMode = filament && mode === 'buy' && !purchase;
  const latest = selected && latestSupplyPurchase(selected);
  const sizeOfRoll = selected ? rollWeight(selected) : 1000;
  const editing = mode === 'rename' ? latest : purchase;
  const [quantity, setQuantity] = useState(String(editing?.quantity ?? (rollsMode ? seed?.rolls || 1 : '')));
  const [weight, setWeight] = useState(String(rollsMode && seed?.weight ? seed.weight : sizeOfRoll));
  const [total, setTotal] = useState(String(editing?.total ?? (rollsMode && seed?.price ? seed.price : rollsMode && latest
    ? Math.round(supplyPurchaseUnitCost(latest) * sizeOfRoll * 100) / 100 : '')));
  const [date, setDate] = useState(editing?.date ?? seed?.date ?? today());
  const [error, setError] = useState('');
  const grams = rollsMode ? Number(quantity) * Number(weight) : Number(quantity);
  const paid = rollsMode ? Number(quantity) * Number(total) : Number(total);
  const unitCost = grams > 0 && total !== '' ? paid / grams : null;
  const lastCount = selected?.stockCounts?.at(-1);
  // Bought on or before the last weighing/count: ask whether it was already counted (by default it was not).
  const beforeCount = mode === 'buy' && lastCount !== undefined && date <= lastCount.date &&
    (!purchase || (selected?.purchases.findIndex(item => item.id === purchase.id) ?? -1) >= lastCount.purchaseCount);
  const title = mode === 'new' ? 'Novo insumo' : mode === 'rename' ? 'Editar insumo'
    : purchase ? 'Corrigir compra' : filament ? 'Comprar rolo' : 'Registrar compra';
  return <CatalogDialog title={title} onClose={onClose}>
    {mode === 'buy' && <p>{selected?.name}</p>}
    <form onSubmit={submitData(async values => {
      if (busy) return;
      const message = await onSave(values);
      if (message) setError(message);
      else onClose();
    })}>
      {mode !== 'buy' && <Field label="Nome do insumo" name="name" maxLength={160} required defaultValue={selected?.name}
        placeholder="Ex.: Argola para chaveiro" />}
      {mode === 'rename' && <>
        <Numeric label="Estoque mínimo (opcional)" name="minimum" value={selected?.minimum ?? ''} step={1} max={maxSupplyStock} required={false} />
        <p>Abaixo desse saldo, o insumo entra na lista de compras.</p>
        {latest && <fieldset className="purchase-fix">
          <legend>Última compra</legend>
          <div className="fields">
            <Numeric label="Quantidade comprada" name="lastQuantity" min={1} max={maxSupplyQuantity} step={1} value={quantity}
              onChange={event => setQuantity(event.target.value)} />
            <Numeric label="Valor total pago (R$)" name="lastTotal" max={1e12} step={0.01} value={total} onChange={event => setTotal(event.target.value)} />
          </div>
          <Field label="Data da compra" name="lastDate" type="date" value={date} onChange={event => setDate(event.target.value)} max={today()} required />
          {unitCost !== null && <p aria-live="polite">Custo por unidade <strong>{supplyUnitMoney(unitCost)}</strong></p>}
          <small>Corrija aqui se digitou a quantidade ou o valor errado.{selected!.purchases.length > 1 && ' Compras anteriores ficam no Histórico.'}</small>
        </fieldset>}
      </>}
      {mode !== 'rename' && <>
        {rollsMode ? <div className="fields">
          <Numeric label="Rolos" name="rolls" min={1} max={100} step={1} value={quantity} onChange={event => setQuantity(event.target.value)} />
          <Numeric label="Peso de cada rolo (g)" name="rollWeight" min={1} max={100_000} step={1} value={weight}
            onChange={event => setWeight(event.target.value)} />
          <Numeric label="Valor de cada rolo (R$)" name="rollPrice" max={1e9} step={0.01} value={total} onChange={event => setTotal(event.target.value)} />
        </div> : <div className="fields">
          <Numeric label={filament ? 'Peso comprado (g)' : 'Quantidade comprada'} name="quantity" min={1} max={maxSupplyQuantity} step={1}
            value={quantity} onChange={event => setQuantity(event.target.value)} />
          <Numeric label="Valor total pago (R$)" name="total" max={1e12} step={0.01} value={total} onChange={event => setTotal(event.target.value)} />
        </div>}
        <Field label="Data da compra" name="date" type="date" value={date} onChange={event => setDate(event.target.value)} max={today()} required />
        {beforeCount && lastCount && <label className="check">
          <input type="checkbox" name="includedInCount" defaultChecked={Boolean(purchase) && (date === lastCount.date
            ? purchase?.includedInCountId === lastCount.id : purchase?.addedAfterCountId !== lastCount.id)} />
          {filament ? `Estes rolos já estavam na balança na pesagem de ${displayDate(lastCount.date)}`
            : `Esta compra já estava incluída na contagem de ${displayDate(lastCount.date)}`}
        </label>}
        {unitCost !== null && <p aria-live="polite">{filament
          ? <>{rollsMode && grams > 0 && <>Entram <strong>{stockUnits(grams)} g</strong> · </>}Custo por kg <strong>{money(unitCost * 1000)}</strong></>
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

  return <CatalogDialog title={`Contar estoque · ${selected.name}`} onClose={onClose}>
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
