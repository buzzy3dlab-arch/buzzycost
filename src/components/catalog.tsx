'use client';

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import dynamic from 'next/dynamic';
import { Calculator, ClipboardList, FileDown, FileText, ImagePlus, Images, ListFilter, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { filamentNames } from '../catalog';
import { catalogProposalPricing, catalogTaxPending, reviewCatalogPrice, roundSavedCatalogPrice } from '../catalog-review';
import type { Data, Product } from '../data';
import { decimal, displayDate, money, searchKey } from '../format';
import type { ReadCatalogPhotos } from '../photos';
import { DEFAULT_MINIMUM_MARGIN, hasPrintedWeight, profitPerPrintHour, quoteCopySafety } from '../pricing';
import { proposalSeed, type ProposalSeed } from '../proposals';
import { totalSupplyCost } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { CopyQuote } from './copy-quote';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Select, Submit, submitData } from './ui/form';

const CatalogPdf = dynamic(() => import('./catalog-publication').then(module => module.CatalogPdf));
const SocialPost = dynamic(() => import('./catalog-publication').then(module => module.SocialPost));

type Overlay = { type: 'options' | 'pdf' | 'round' } | { type: 'product' | 'social' | 'edit'; product: Product };
type Review = ReturnType<typeof reviewCatalogPrice>;
const reviewFilters = [
  { id: '', name: 'Todas as situações' },
  { id: 'margin', name: 'Abaixo da margem' },
  { id: 'fees', name: 'Taxas a confirmar' },
  { id: 'incomplete', name: 'Dados incompletos' }
];

export function Catalog({ data, busy, save, newPrice, openPhoto, recalculate, createOrder, createProposal, readPhotos, photoRevision, active }: {
  data: Data; busy: boolean; save: Save; newPrice: () => void; openPhoto: (product: Product) => void; recalculate: (product: Product) => void;
  createOrder: (product: Product) => void; createProposal: (seed: ProposalSeed) => void;
  readPhotos: ReadCatalogPhotos; photoRevision: number; active: boolean;
}) {
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState('');
  const [reviewFilter, setReviewFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [reviewPrices, setReviewPrices] = useState(false);
  const [useDefaults, setUseDefaults] = useState(false);
  const [pageItems, setPageItems] = useState<Product[]>([]);
  const [photos, setPhotos] = useState<Map<string, string>>(() => new Map());
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const channels = useMemo(() => [...new Set(data.products.map(product => product.channel))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR')), [data.products]);
  const indexed = useMemo(() => data.products.slice().reverse().map(product => ({ product, key: searchKey(product.name) })), [data.products]);
  const search = searchKey(query.trim());
  const activeChannel = channels.length > 1 && channels.includes(channel) ? channel : '';
  const hasCostDefaults = data.settings.defaultPackaging !== undefined || data.settings.defaultFinishing !== undefined;
  const matches = useMemo(() => indexed.filter(({ product, key }) =>
    key.includes(search) && (!activeChannel || activeChannel === product.channel))
    .map(({ product }) => product), [indexed, search, activeChannel]);
  const reviews = useMemo(() => {
    if (!reviewFilter) return new Map<string, Review>();
    return new Map(matches.map(product => [product.id, reviewCatalogPrice(product, data, reviewPrices && useDefaults)]));
  }, [matches, data, reviewPrices, useDefaults, reviewFilter]);
  const products = useMemo(() => matches.filter(product => {
    const review = reviews.get(product.id);
    if (reviewFilter === 'incomplete') return review?.kind === 'blocked';
    if (reviewFilter === 'margin') return review?.kind === 'ready' && !review.savedSale.meetsMargin;
    if (reviewFilter === 'fees') return review?.kind === 'ready' ? review.taxPending : catalogTaxPending(product, data);
    return true;
  }), [matches, reviewFilter, reviews, data]);

  useEffect(() => {
    if (!active || !pageItems.length) return;
    const request = new AbortController();
    void readPhotos(pageItems.map(item => item.id), request.signal).then(images => {
      if (!request.signal.aborted) setPhotos(images);
    }).catch(() => {
      if (!request.signal.aborted) setPhotos(new Map());
    });
    return () => request.abort();
  }, [active, pageItems, photoRevision, readPhotos]);

  function openMenu(event: MouseEvent<HTMLButtonElement>, menu: Overlay) {
    opener.current = event.currentTarget;
    setOverlay(menu);
  }

  function closeMenu() {
    setOverlay(null);
    requestAnimationFrame(() => {
      const button = opener.current;
      if (button?.isConnected) button.focus({ preventScroll: true });
      else searchInput.current?.focus({ preventScroll: true });
    });
  }

  const productInMenu = overlay?.type === 'product' ? overlay.product : null;
  const missingWeight = productInMenu?.inputs && !hasPrintedWeight(productInMenu.inputs.materials);
  const menuReview = productInMenu ? reviews.get(productInMenu.id) ?? reviewCatalogPrice(productInMenu, data) : undefined;
  const savedRevenue = productInMenu ? productInMenu.price * productInMenu.units : 0;
  const savedProfit = productInMenu ? savedRevenue - productInMenu.cost - productInMenu.fees : 0;
  const copySafety = quoteCopySafety(menuReview?.kind === 'ready' ? menuReview.savedSale : {
    profit: savedProfit,
    meetsMargin: savedRevenue > 0 && savedProfit + 1e-9 >= savedRevenue * (data.settings.minimumMargin ?? DEFAULT_MINIMUM_MARGIN) / 100
  });
  const rounding = useMemo(() => {
    if (overlay?.type !== 'round') return null;
    const updates = new Map<string, Product>();
    const samples: { id: string; name: string; from: number; to: number }[] = [];
    let blocked = 0;
    for (const product of products) {
      const result = roundSavedCatalogPrice(product, data);
      if (result.kind === 'blocked') blocked += 1;
      if (result.kind !== 'ready') continue;
      updates.set(product.id, result.product);
      if (samples.length < 5) samples.push({ id: product.id, name: product.name, from: product.price, to: result.product.price });
    }
    return { updates, samples, blocked };
  }, [overlay, products, data]);

  return <>
    <PageTitle className="catalog-title" title="Catálogo" active={active}>
      <div className="row catalog-page-actions">
        <Button onClick={event => openMenu(event, { type: 'options' })} aria-haspopup="dialog" aria-label="Opções do catálogo">
          <MoreHorizontal aria-hidden="true" /><span>Opções</span>
        </Button>
        <Button variant="primary" onClick={newPrice}><Plus aria-hidden="true" /> Nova cotação</Button>
      </div>
    </PageTitle>
    <section className="panel catalog-panel" aria-label="Peças do catálogo">
      <div className="catalog-toolbar">
        <div className="catalog-search">
          <Search aria-hidden="true" />
          <input ref={searchInput} type="search" aria-label="Buscar produto" placeholder="Buscar peça…" value={query}
            onChange={event => setQuery(event.target.value)} />
        </div>
        <Button className={activeChannel || reviewFilter ? 'catalog-filter-active' : undefined}
          aria-expanded={showFilters} aria-controls="catalog-filters" onClick={() => setShowFilters(current => !current)}>
          <ListFilter aria-hidden="true" /> {activeChannel || reviewFilter ? 'Filtros ativos' : 'Filtrar'}
        </Button>
      </div>
      <div className="catalog-filters fields" id="catalog-filters" hidden={!showFilters}>
        {channels.length > 1 && <Select label="Canal" value={activeChannel} onChange={event => setChannel(event.target.value)}
          options={[{ id: '', name: 'Todos os canais' }, ...channels.map(name => ({ id: name, name }))]} />}
        <Select label="Revisão de preço" value={reviewFilter} options={reviewFilters}
          onChange={event => setReviewFilter(event.target.value)} />
      </div>
      {reviewPrices && <div className="catalog-review-options">
        <div className="panel-head"><strong>Revisão de preços</strong>
          <Button size="small" onClick={() => setReviewPrices(false)}>Encerrar revisão</Button>
        </div>
        {hasCostDefaults && <label className="check"><input type="checkbox" checked={useDefaults} onChange={event => setUseDefaults(event.target.checked)} />
          Usar embalagem e acabamento padrão</label>}
      </div>}
      <Table cardsOnMobile columns={['Peça', 'Valores por peça', 'Ações']} onPageItems={setPageItems}
        empty={data.products.length ? 'Nenhuma peça encontrada.' : 'Salve uma cotação para adicionar a primeira peça.'}
        items={products} filter={JSON.stringify([search, activeChannel, reviewFilter])}
        cells={product => {
          const review = reviews.get(product.id) ?? (reviewPrices ? reviewCatalogPrice(product, data, useDefaults) : undefined);
          const photo = photos.get(product.id);
          const photoAction = photo ? 'Abrir foto' : 'Adicionar foto';
          return [
            <div className="catalog-product">
              <Button className="catalog-thumbnail" aria-label={`${photoAction} de ${product.name}`} title={photoAction} onClick={() => openPhoto(product)}>
                {photo ? <img src={photo} width={54} height={54} alt="" decoding="async" /> : <ImagePlus aria-hidden="true" />}
              </Button>
              <div className="catalog-identity">
                <strong>{product.name}</strong>
                <small>{product.channel} · {product.units} un.</small>
              </div>
            </div>,
            <div className="catalog-price">
              <div><strong>{money(product.price)}</strong><small>{review ? 'Venda salva por peça' : 'Venda por peça'}</small></div>
              <small className="catalog-cost">Custo salvo por peça <span>{money(product.cost / product.units)}</span></small>
              {review?.kind === 'ready' && <>
                <div><strong>{money(review.result.unitSale)}</strong><small>ideal hoje</small></div>
                {!review.savedSale.meetsMargin && <small className="catalog-review-warning">Abaixo da margem</small>}
              </>}
              {review?.kind === 'blocked' && <small>{review.reason}</small>}
              {reviewFilter === 'fees' && <small>Taxas a confirmar</small>}
            </div>,
            <div className="catalog-actions">
              <Button size="small" onClick={() => recalculate(review?.kind === 'ready' ? { ...product, inputs: review.inputs } : product)}>
                <Calculator aria-hidden="true" /> Recalcular
              </Button>
              <Button className="catalog-more" aria-haspopup="dialog" aria-label={`Mais ações de ${product.name}`} title="Mais ações"
                onClick={event => openMenu(event, { type: 'product', product })}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </div>
          ];
        }} />
    </section>
    {overlay?.type === 'options' && <CatalogDialog title="Opções do catálogo" onClose={closeMenu}>
      <div className="catalog-menu-actions">
        <Button disabled={!products.length} onClick={() => setOverlay({ type: 'pdf' })}>
          <FileDown aria-hidden="true" /> Catálogo em PDF
        </Button>
        <Button disabled={!data.products.length} onClick={() => { setReviewPrices(current => !current); closeMenu(); }}>
          <Calculator aria-hidden="true" /> {reviewPrices ? 'Encerrar revisão' : 'Revisar preços'}
        </Button>
        <Button disabled={!products.length || busy} onClick={() => setOverlay({ type: 'round' })}>
          <Calculator aria-hidden="true" /> Arredondar preços salvos
        </Button>
      </div>
    </CatalogDialog>}
    {rounding && <CatalogDialog title="Arredondar preços salvos" onClose={closeMenu}>
      <p>Os preços das peças filtradas sobem para o próximo múltiplo de R$ 0,50 abaixo de R$ 10 e para o próximo real a partir de R$ 10.</p>
      {rounding.updates.size > 0 ? <>
        <dl>{rounding.samples.map(item => <div key={item.id}><dt>{item.name}</dt>
          <dd>{money(item.from)} para {money(item.to)}</dd></div>)}</dl>
        {rounding.updates.size > rounding.samples.length && <p>Mais {rounding.updates.size - rounding.samples.length} peças receberão o ajuste.</p>}
      </> : <p>Nenhum preço disponível para arredondar.</p>}
      {rounding.blocked > 0 && <p>{rounding.blocked === 1
        ? '1 peça precisa ser recalculada para validar o preço.'
        : `${rounding.blocked} peças precisam ser recalculadas para validar o preço.`}</p>}
      <div className="row publication-actions">
        <Button variant="primary" disabled={busy || !rounding.updates.size} onClick={() => {
          const count = rounding.updates.size;
          const updates = data.products.map(product => rounding.updates.get(product.id) ?? product);
          closeMenu();
          void save({ ...data, products: updates }, count === 1 ? '1 preço arredondado.' : `${count} preços arredondados.`);
        }}>{rounding.updates.size === 1 ? 'Arredondar 1 preço' : `Arredondar ${rounding.updates.size} preços`}</Button>
      </div>
    </CatalogDialog>}
    {productInMenu && <CatalogDialog title={productInMenu.name} onClose={closeMenu}>
      <div className="catalog-menu-actions">
        <Button disabled={busy || missingWeight} onClick={() => {
          const quotedProduct = menuReview?.kind === 'ready' ? { ...productInMenu, inputs: menuReview.inputs } : productInMenu;
          const pricing = catalogProposalPricing(productInMenu, data, menuReview);
          closeMenu();
          createProposal(proposalSeed(quotedProduct, pricing));
        }}><FileText aria-hidden="true" /> Gerar orçamento</Button>
        <Button disabled={busy} onClick={() => {
          closeMenu();
          createOrder(productInMenu);
        }}><ClipboardList aria-hidden="true" /> Criar encomenda</Button>
        <Button disabled={busy} onClick={() => setOverlay({ type: 'edit', product: productInMenu })}>
          <Pencil aria-hidden="true" /> Editar peça
        </Button>
        {missingWeight
          ? <p>Informe o peso em Recalcular para copiar o orçamento.</p>
          : <CopyQuote name={productInMenu.name} units={productInMenu.units} unitPrice={productInMenu.price} safety={copySafety} />}
        <Button onClick={() => setOverlay({ type: 'social', product: productInMenu })}>
          <Images aria-hidden="true" /> Criar post
        </Button>
      </div>
      <ProductDetails product={productInMenu} review={menuReview} />
      <div className="catalog-menu-footer">
        <Button className="catalog-delete" disabled={busy} onClick={() => {
          if (!window.confirm('Excluir esta cotação do catálogo?')) return;
          closeMenu();
          void save({ ...data, products: data.products.filter(product => product.id !== productInMenu.id) }, 'Produto excluído.');
        }}><Trash2 aria-hidden="true" /> Excluir cotação</Button>
      </div>
    </CatalogDialog>}
    {overlay?.type === 'edit' && <EditProduct product={overlay.product} busy={busy} onClose={closeMenu}
      onSave={(id, name, description) => {
        if (!data.products.some(product => product.id === id)) return Promise.resolve(false);
        const products = data.products.map(product => product.id === id ? { ...product, name, description } : product);
        return save({ ...data, products }, 'Peça atualizada.');
      }} onSaved={name => {
        if (search && !searchKey(name).includes(search)) setQuery(name);
        closeMenu();
      }} />}
    {overlay?.type === 'pdf' && <CatalogPdf products={products} readPhotos={readPhotos} onClose={closeMenu} />}
    {overlay?.type === 'social' && <SocialPost product={overlay.product} readPhotos={readPhotos} onClose={closeMenu} />}
  </>;
}

function EditProduct({ product, busy, onClose, onSave, onSaved }: {
  product: Product; busy: boolean; onClose: () => void;
  onSave: (id: string, name: string, description?: string) => Promise<boolean>; onSaved: (name: string) => void;
}) {
  const [draft, setDraft] = useState(product.name);
  const [description, setDescription] = useState(product.description ?? '');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const name = draft.trim();
  const disabled = busy || saving || !name || (name === product.name && description.trim() === (product.description ?? ''));

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  return <CatalogDialog title="Editar peça" onClose={onClose}>
    <form className="catalog-rename-form" onSubmit={submitData(async (_data, form) => {
      if (disabled || sending.current) return;
      sending.current = true;
      setSaving(true);
      setFailed(false);
      try {
        const saved = await onSave(product.id, name, description.trim() || undefined);
        if (!form.isConnected) return;
        if (saved) onSaved(name);
        else setFailed(true);
      } finally {
        sending.current = false;
        if (form.isConnected) setSaving(false);
      }
    })}>
      <Field ref={input} label="Nome da peça" name="name" required maxLength={160} value={draft} disabled={busy || saving}
        onChange={event => { setDraft(event.target.value); setFailed(false); }} />
      <label className="publication-caption">Descrição para clientes
        <textarea maxLength={500} rows={4} value={description} disabled={busy || saving}
          onChange={event => { setDescription(event.target.value); setFailed(false); }} />
      </label>
      <p>A descrição aparece no PDF e na legenda da postagem.</p>
      {failed && <p className="status error" role="alert">Não foi possível salvar a peça. Tente novamente.</p>}
      <Submit busy={disabled}>{saving ? 'Salvando…' : 'Salvar peça'}</Submit>
    </form>
  </CatalogDialog>;
}

function ProductDetails({ product, review }: { product: Product; review?: Review }) {
  const current = review?.kind === 'ready' ? review : undefined;
  const savedProfit = product.price * product.units - product.cost - product.fees;
  const hourly = profitPerPrintHour(current?.savedSale.profit ?? savedProfit, (product.inputs?.minutes ?? 0) / 60);
  const filament = product.inputs?.filament;
  const difference = current && Math.round((current.result.unitSale - product.price) * 100) / 100;
  return <details className="quote-options catalog-details">
    <summary>Detalhes da cotação</summary>
    {product.description && <p>{product.description}</p>}
    <dl>
      <div><dt>Canal</dt><dd>{product.channel}</dd></div>
      <div><dt>Quantidade</dt><dd>{product.units} un.</dd></div>
      <div><dt>Custo de produção do lote</dt><dd>{money(product.cost)}</dd></div>
      {product.inputs?.supplies?.length ? <div><dt>Insumos do lote</dt>
        <dd>{money(totalSupplyCost(product.inputs.supplies, product.units))}</dd></div> : null}
      <div><dt>Data da cotação</dt><dd>{displayDate(product.date)}</dd></div>
      {filament && <div><dt>Filamento</dt><dd>{filamentNames[filament.type]} · {money(filament.pricePerKg)}/kg</dd></div>}
      <div><dt>Lucro por peça no preço salvo</dt><dd>{money((current?.savedSale.profit ?? savedProfit) / product.units)}</dd></div>
      {hourly !== null && <div><dt>Lucro por hora de impressão</dt><dd>{money(hourly)}/h</dd></div>}
      {current && <>
        <div><dt>Diferença para o preço ideal</dt><dd>{difference ? `${difference > 0 ? '+' : ''}${money(difference)}` : 'Mesmo preço'}</dd></div>
        {current.savedSale.revenue > 0 && <div><dt>Margem no preço salvo</dt><dd>{decimal(current.savedSale.margin)}%</dd></div>}
        {!current.savedSale.meetsMargin && <div><dt>Margem mínima</dt><dd>{decimal(current.result.minimumMargin)}%</dd></div>}
      </>}
    </dl>
    <div className="row">
      {(current?.estimated ?? product.estimated) && <Tag>Estimativa</Tag>}
      {(current?.taxPending ?? product.taxPending) && <Tag>Taxas não confirmadas</Tag>}
    </div>
  </details>;
}
