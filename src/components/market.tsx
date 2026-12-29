'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Download, ExternalLink, Flame, Gauge, Package, Pencil, Plus, Search, Target, Trash2, Upload } from 'lucide-react';
import type { Data, MarketItem, MarketPrice } from '../data';
import { csv } from '../data';
import { decimal, displayDate, download, money, searchKey, text } from '../format';
import { analyzeMarketItem, importMarketPrices, MINIMUM_COVERAGE, marketCompetitors, marketCriteria, marketCriterionNames, marketCsvColumns,
  marketResults, marketSearches, marketWeights, newMarketItem, OPPORTUNITY_SCORE, PRICE_WINDOW_DAYS, upcomingSeasons, type MarketAnalysis } from '../market';
import { marketDemandNames, marketDemands, marketEaseNames, marketEases, marketLicenseNames, marketLicenses, marketSeasonNames, marketSeasons,
  marketSourceNames, marketSources, marketStageNames, marketStages } from '../market-options';
import { favoriteTrend, isRadarPrice, modelName, withRadar } from '../market-radar';
import type { MarketRadar } from '../use-market-radar';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import type { Links } from './links';
import { MarketRadarPanel } from './market-radar';
import { Button } from './ui/button';
import { PageTitle, Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

type Context = { data: Data; busy: boolean; save: Save; day: string; reload?: () => void };
type Filter = 'active' | 'opportunities' | 'rising' | 'testing' | 'dropped';
type Sort = 'score' | 'hour' | 'margin' | 'name';

const filters: { id: Filter; name: string; test: (entry: MarketAnalysis) => boolean }[] = [
  { id: 'active', name: 'Todos', test: entry => entry.item.stage !== 'dropped' },
  { id: 'opportunities', name: 'Oportunidades', test: entry => entry.opportunity },
  { id: 'rising', name: 'Com procura em alta', test: entry => entry.rising },
  { id: 'testing', name: 'Em teste', test: entry => entry.item.stage === 'testing' },
  { id: 'dropped', name: 'Descartados', test: entry => entry.item.stage === 'dropped' }
];
const sorts = [{ id: 'score', name: 'Maior nota' }, { id: 'hour', name: 'Maior lucro por hora' }, { id: 'margin', name: 'Maior margem' }, { id: 'name', name: 'Nome' }];
const names = <T extends string>(ids: readonly T[], labels: Record<T, string>) => ids.map(id => ({ id: id as string, name: labels[id] }));
const optional = (options: { id: string; name: string }[], none = 'Não informado') => [{ id: '', name: none }, ...options];
const percent = (value: number) => `${value > 0 ? '+' : ''}${decimal(Math.round(value))}%`;
const duration = (minutes: number) => minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)}h${String(Math.round(minutes % 60)).padStart(2, '0')}`;

/** What stops a product with a good score from being an opportunity, or what is missing to score it. */
function pendingText({ item, score, missing, licensed, production, reference, sale, channelMissing }: MarketAnalysis) {
  if (channelMissing) return 'O canal de venda foi excluído. Escolha outro em Editar.';
  if (item.license === 'personal') return 'A licença não permite vender este modelo.';
  if (sale && sale.profit <= 0) return 'O preço de mercado não cobre o custo e as taxas.';
  if (!reference) return `Registre um preço dos últimos ${PRICE_WINDOW_DAYS} dias.`;
  if (!production) return 'Ligue a uma peça do catálogo ou informe peso e tempo.';
  if (score === null) return `Para dar a nota, falta: ${missing.map(key => marketCriterionNames[key].toLocaleLowerCase('pt-BR')).join(', ')}.`;
  if (!licensed) return 'Confira se a licença permite vender.';
  return '';
}

export function Market({ data, busy, save, day, reload, links, radar, onCalculate }: Context & { links: Links; radar: MarketRadar; onCalculate: () => void }) {
  const items = useMemo(() => data.market ?? [], [data.market]);
  const analyses = useMemo(() => withRadar(items, radar.runs).map(item => analyzeMarketItem(item, data, day)), [items, radar.runs, data, day]);
  const [filter, setFilter] = useState<Filter>('active');
  const [sort, setSort] = useState<Sort>('score');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const active = filters.find(entry => entry.id === filter)!;
  const search = searchKey(query.trim());
  const order: Record<Sort, (a: MarketAnalysis, b: MarketAnalysis) => number> = {
    score: (a, b) => (b.score ?? -1) - (a.score ?? -1),
    hour: (a, b) => (b.perHour ?? -Infinity) - (a.perHour ?? -Infinity) || 0,
    margin: (a, b) => (b.sale?.margin ?? -Infinity) - (a.sale?.margin ?? -Infinity) || 0,
    name: () => 0
  };
  const visible = analyses.filter(entry => active.test(entry) && searchKey(entry.item.name).includes(search))
    .sort((a, b) => order[sort](a, b) || a.item.name.localeCompare(b.item.name, 'pt-BR'));
  const count = (id: Filter) => analyses.filter(filters.find(entry => entry.id === id)!.test).length;
  const best = analyses.filter(entry => entry.item.stage !== 'dropped' && entry.perHour !== null).sort((a, b) => b.perHour! - a.perHour!)[0];
  const viewed = analyses.find(entry => entry.item.id === viewing);
  const context = { data, busy, save, day, reload };

  return <>
    <PageTitle title="Mercado" description="O que vale a pena produzir: preço de mercado, seu custo e lucro por hora de impressora.">
      <div className="row">
        <Button disabled={busy} onClick={() => setImporting(true)}><Upload aria-hidden="true" /> Importar preços</Button>
        <Button variant="primary" disabled={busy} onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Novo produto</Button>
      </div>
    </PageTitle>
    <MarketRadarPanel radar={radar} items={items} busy={busy} onOpen={setViewing} onFavorite={(trend, run) => void save({ ...data,
      market: [...items, favoriteTrend(trend, run, crypto.randomUUID(), crypto.randomUUID())] }, `${trend.name} entrou nos favoritos.`)} />
    <section className="market-metrics" aria-label="Resumo do mercado">
      <Metric icon={<Package />} label="Favoritos" value={String(count('active'))} />
      <Metric icon={<Target />} label="Oportunidades" value={String(count('opportunities'))} />
      <Metric icon={<Flame />} label="Favoritos em alta" value={String(count('rising'))} />
      <Metric icon={<Gauge />} label="Melhor lucro por hora" value={best ? money(best.perHour!) : '—'} detail={best?.item.name} />
    </section>
    <section className="panel" aria-label="Radar de produtos">
      {items.length > 0 && <>
        <div className="market-tools">
          <div className="catalog-search"><Search aria-hidden="true" />
            <input type="search" aria-label="Buscar produto" placeholder="Buscar produto…" value={query} onChange={event => setQuery(event.target.value)} /></div>
          <select aria-label="Ordenar por" value={sort} onChange={event => setSort(event.target.value as Sort)}>
            {sorts.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select>
        </div>
        <div className="type-filter market-filter" role="group" aria-label="Filtro de produtos">
          {filters.filter(entry => entry.id === 'active' || entry.id === filter || count(entry.id) > 0).map(entry =>
            <Button key={entry.id} aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>{entry.name} {count(entry.id)}</Button>)}
        </div>
      </>}
      {visible.length ? <div className="market-list">{visible.map(entry =>
        <MarketCard key={entry.item.id} entry={entry} onOpen={() => setViewing(entry.item.id)} />)}</div>
        : <p className="empty">{items.length ? 'Nenhum produto neste filtro.'
          : 'Favorite um produto do radar ou cadastre um que você viu vendendo. O sistema calcula a nota e o lucro por hora.'}</p>}
      <details className="market-help"><summary>Como a nota é calculada</summary>
        <p>{marketCriteria.map(key => `${marketCriterionNames[key]} ${marketWeights[key]}%`).join(' · ')}. Sem algum dado, a nota usa os demais,
          desde que eles somem {MINIMUM_COVERAGE}% do peso. Vira oportunidade com nota {OPPORTUNITY_SCORE} ou mais, lucro positivo e licença que permite vender.</p>
      </details>
    </section>
    <SeasonCalendar items={items} day={day} />
    {viewed && !editing && <MarketDetail {...context} entry={viewed} searchName={modelName(viewed.item.name, radar.runs)} links={links} onCalculate={onCalculate}
      onEdit={() => setEditing(viewed.item.id)} onClose={() => setViewing(null)} />}
    {editing && <MarketForm key={editing} {...context} item={items.find(item => item.id === editing)}
      onSaved={id => setViewing(id)} onClose={() => setEditing(null)} />}
    {importing && <MarketImport {...context} onClose={() => setImporting(false)} />}
  </>;
}

function Metric({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail?: string }) {
  return <div className="panel market-metric"><span aria-hidden="true">{icon}</span><p>{label}</p><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

function MarketCard({ entry, onOpen }: { entry: MarketAnalysis; onOpen: () => void }) {
  const { item, score, reference, sale, perHour, opportunity } = entry;
  const pending = pendingText(entry);
  return <button type="button" className="market-card" onClick={onOpen} aria-label={`Ver análise de ${item.name}`}>
    <span className="market-card-head">
      <span className="market-score" data-good={opportunity || undefined}><strong>{score ?? '—'}</strong><small>/100</small></span>
      <span className="market-name"><strong>{item.name}</strong>
        <span className="row">{opportunity ? <Tag>Oportunidade</Tag> : <Tag neutral>{marketStageNames[item.stage]}</Tag>}
          {item.trend !== undefined && <Tag neutral>Procura {percent(item.trend)}</Tag>}
          {entry.stale && <Tag neutral>Dados antigos</Tag>}</span></span>
    </span>
    <span className="market-figures">
      <span><small>Preço de mercado</small><strong>{reference ? money(reference.median) : '—'}</strong></span>
      <span><small>Lucro por peça</small><strong>{sale ? money(sale.profit) : '—'}</strong></span>
      <span><small>Lucro por hora</small><strong>{perHour === null ? '—' : money(perHour)}</strong></span>
    </span>
    {pending && <small className="market-pending">{pending}</small>}
  </button>;
}

function SeasonCalendar({ items, day }: { items: MarketItem[]; day: string }) {
  const seasons = upcomingSeasons(day).filter(season => season.daysLeft <= 180);
  return <section className="panel market-seasons" aria-labelledby="market-seasons-title">
    <h2 id="market-seasons-title"><CalendarDays aria-hidden="true" /> Próximas datas</h2>
    <ul>{seasons.map(({ season, name, date, daysLeft, prepareOn, preparing }) => {
      const chosen = items.filter(item => item.season === season && item.stage !== 'dropped');
      return <li key={season}>
        <span><strong>{name}</strong><small>{displayDate(date)} · {daysLeft === 0 ? 'hoje' : daysLeft === 1 ? 'amanhã' : `em ${daysLeft} dias`}</small></span>
        <small>{chosen.length ? chosen.map(item => item.name).join(', ') : 'Nenhum produto marcado para esta data'}</small>
        {preparing ? <Tag>Hora de preparar</Tag> : <Tag neutral>Preparar em {displayDate(prepareOn).slice(0, 5)}</Tag>}
      </li>;
    })}</ul>
  </section>;
}

function MarketDetail({ entry, data, busy, save, day, reload, links, searchName, onCalculate, onEdit, onClose }: Context & {
  entry: MarketAnalysis; searchName: string; links: Links; onCalculate: () => void; onEdit: () => void; onClose: () => void;
}) {
  const { item, reference, production, sale, perHour, scores, score, coverage } = entry;
  const product = data.products.find(other => other.id === item.productId);
  const results = product && marketResults(product.id, data);
  const pending = pendingText(entry);
  const [formVersion, setFormVersion] = useState(0);
  const [error, setError] = useState('');
  // `item` also carries what the radar found: only the saved product may be changed and saved.
  const update = (change: (saved: MarketItem) => Partial<MarketItem>, message: string, undoable = false) =>
    save({ ...data, market: (data.market ?? []).map(other => other.id === item.id ? { ...other, ...change(other) } : other) }, message, undefined,
      undoable ? { undoable: true } : undefined);
  const removePrice = (id: string) => update(saved => isRadarPrice(id) ? { ignoredPrices: [...saved.ignoredPrices ?? [], id].slice(-1000) }
    : { prices: saved.prices.filter(other => other.id !== id) }, 'Preço excluído.', true);
  const competitors = marketCompetitors(item.prices);
  const changes = new Map(competitors.map(({ latest, change }) => [latest.id, change]));
  const history = [...item.prices].reverse().sort((a, b) => b.date.localeCompare(a.date));

  return <CatalogDialog title={item.name} onClose={onClose}>
    <div className="row record-links">
      <Button size="small" disabled={busy} onClick={onEdit}><Pencil aria-hidden="true" /> Editar dados</Button>
      {product ? <Button size="small" onClick={() => { onClose(); links.openProduct(product.id); }}><Package aria-hidden="true" /> Ver no catálogo</Button>
        : <Button size="small" onClick={() => { onClose(); onCalculate(); }}>Abrir calculadora</Button>}
    </div>
    {pending ? <p className="status">{pending}</p> : entry.opportunity && <p className="status">Boa oportunidade: nota {score}, com lucro e licença para vender.</p>}
    <dl>
      <div><dt>Nota</dt><dd>{score === null ? 'Faltam dados' : `${score}/100`}{score !== null && coverage < 100 ? ` (com ${coverage}% dos dados)` : ''}</dd></div>
      <div><dt>Preço de mercado</dt><dd>{reference ? money(reference.median) : '—'}</dd></div>
      {reference && reference.count > 1 && <div><dt>Faixa em {reference.count} concorrentes</dt><dd>{money(reference.lowest)} a {money(reference.highest)}</dd></div>}
      {product && <div><dt>Seu preço no catálogo</dt><dd>{money(product.price)}</dd></div>}
      <div><dt>Custo por peça{production?.source === 'estimate' ? ' (estimado)' : ''}</dt><dd>{production ? money(production.cost) : '—'}</dd></div>
      {production && production.minutes > 0 && <div><dt>Impressão por peça</dt><dd>{duration(production.minutes)}</dd></div>}
      {sale && <><div><dt>Taxas e imposto</dt><dd>{money(sale.fees)}</dd></div>
        <div><dt>Lucro por peça</dt><dd>{money(sale.profit)} ({decimal(Math.round(sale.margin))}%)</dd></div></>}
      <div><dt>Lucro por hora de impressora</dt><dd>{perHour === null ? '—' : money(perHour)}</dd></div>
      <div><dt>Licença</dt><dd>{marketLicenseNames[item.license]}</dd></div>
      {item.season && <div><dt>Data</dt><dd>{marketSeasonNames[item.season]}</dd></div>}
    </dl>
    <h3 className="market-heading">Critérios da nota</h3>
    <ul className="market-criteria">{marketCriteria.map(key => <li key={key}>
      <span>{marketCriterionNames[key]} <small>peso {marketWeights[key]}%</small></span>
      <span className="market-bar" aria-hidden="true"><i style={{ width: `${scores[key] ?? 0}%` }} /></span>
      <strong>{scores[key] === null ? '—' : Math.round(scores[key]!)}</strong>
    </li>)}</ul>
    {results && <><h3 className="market-heading">Resultado real</h3>{results.units ? <dl>
      <div><dt>Vendidas</dt><dd>{results.units} un.</dd></div>
      <div><dt>Receita</dt><dd>{money(results.revenue)}</dd></div>
      <div><dt>Lucro{results.estimated ? ' (parte estimada)' : ''}</dt><dd>{money(results.profit)}</dd></div>
      {production && production.minutes > 0 && <div><dt>Lucro por hora</dt>
        <dd>{money(results.profit / (results.units * production.minutes / 60))}</dd></div>}
    </dl> : <p>Nenhuma venda desta peça até agora.</p>}</>}
    <h3 className="market-heading">Pesquisar</h3>
    <div className="row">{[...marketSearches(item.name, searchName), ...(item.modelLink ? [{ name: 'Modelo 3D', url: item.modelLink }] : [])].map(site =>
      <a key={site.name} className="button small" href={site.url} target="_blank" rel="noopener noreferrer">{site.name} <ExternalLink aria-hidden="true" /></a>)}</div>
    <h3 className="market-heading">Registrar preço</h3>
    <form key={formVersion} onSubmit={submitData(async values => {
      if (busy) return;
      const link = text(values, 'link');
      if (link && !/^https?:\/\/\S+$/i.test(link)) return setError('O link precisa começar com http:// ou https://.');
      const seller = text(values, 'seller');
      const price: MarketPrice = { id: crypto.randomUUID(), source: text(values, 'source') as MarketPrice['source'], price: Number(text(values, 'price')),
        date: text(values, 'date'), ...(seller ? { seller } : {}), ...(link ? { link } : {}) };
      setError('');
      if (await update(saved => ({ prices: [...saved.prices, price] }), 'Preço registrado.')) setFormVersion(version => version + 1);
      else setError('Não foi possível registrar o preço. Tente novamente.');
    })}>
      <div className="fields">
        <Select label="Onde" name="source" options={names(marketSources, marketSourceNames)} />
        <Numeric label="Preço (R$)" name="price" value="" min={0.01} step={0.01} />
        <Field label="Vendedor (opcional)" name="seller" maxLength={160} list="market-sellers" autoComplete="off" />
        <Field label="Visto em" name="date" type="date" max={day} defaultValue={day} required />
      </div>
      <datalist id="market-sellers">{[...new Set(item.prices.flatMap(price => price.seller ?? []))].map(seller => <option key={seller} value={seller} />)}</datalist>
      <Field label="Link do anúncio (opcional)" name="link" type="url" maxLength={500} />
      {reload ? <div className="row"><p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar</Button></div>
        : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Registrar preço</Submit>
    </form>
    {history.length > 0 && <><h3 className="market-heading">Histórico de preços</h3><ul className="market-prices">{history.map(price => {
      const change = changes.get(price.id);
      return <li key={price.id}>
        <span><strong>{price.seller ?? marketSourceNames[price.source]}</strong><small>{price.seller ? `${marketSourceNames[price.source]} · ` : ''}{displayDate(price.date)}{isRadarPrice(price.id) && ' · encontrado pela IA'}
          {price.link && <> · <a href={price.link} target="_blank" rel="noopener noreferrer">anúncio</a></>}</small></span>
        <span className="market-price"><strong>{money(price.price)}</strong>{change !== null && change !== undefined && change !== 0 && <small>{percent(change)}</small>}</span>
        <Button size="small" disabled={busy} aria-label={`Excluir preço de ${money(price.price)} em ${displayDate(price.date)}`}
          onClick={() => void removePrice(price.id)}><Trash2 aria-hidden="true" /></Button>
      </li>;
    })}</ul></>}
    {item.notes && <><h3 className="market-heading">Observações</h3><p className="market-notes">{item.notes}</p></>}
  </CatalogDialog>;
}

function MarketForm({ item, data, busy, save, day, reload, onSaved, onClose }: Context & {
  item?: MarketItem; onSaved: (id: string | null) => void; onClose: () => void;
}) {
  const [error, setError] = useState('');
  const [productId, setProductId] = useState(data.products.some(product => product.id === item?.productId) ? item!.productId! : '');
  const [name, setName] = useState(item?.name ?? '');
  const market = data.market ?? [];
  const channels = [{ id: 'direct', name: 'Venda direta' }, { id: 'nuvemshop', name: 'Nuvemshop (cartão)' },
    ...data.channels.filter(channel => channel.id !== 'direct' && (!channel.archived || item?.channelId === `custom:${channel.id}`))
      .map(channel => ({ id: `custom:${channel.id}`, name: channel.name }))];
  const products = [...data.products].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  async function submit(values: FormData) {
    if (busy) return;
    const pick = <T extends string>(key: string) => (text(values, key) || undefined) as T | undefined;
    const figure = (key: string) => text(values, key) === '' ? undefined : Number(text(values, key));
    const title = name.trim().replace(/\s+/g, ' ');
    if (!title) return setError('Informe o nome do produto.');
    if (market.some(other => other.id !== item?.id && searchKey(other.name) === searchKey(title))) return setError('Já existe um produto com esse nome no Mercado.');
    const modelLink = text(values, 'modelLink');
    if (modelLink && !/^https?:\/\/\S+$/i.test(modelLink)) return setError('O link precisa começar com http:// ou https://.');
    let estimate = item?.estimate;
    if (!productId) {
      const grams = figure('grams') ?? 0;
      const minutes = (figure('hours') ?? 0) * 60 + (figure('minutes') ?? 0);
      if ((grams > 0) !== (minutes > 0)) return setError('Informe o peso e o tempo de impressão, ou deixe os dois vazios.');
      const extras = figure('extras');
      estimate = grams > 0 ? { grams, minutes, ...(extras ? { extras } : {}) } : undefined;
    }
    const signals = { demand: pick<NonNullable<MarketItem['demand']>>('demand'), competitors: figure('competitors'), trend: figure('trend') };
    const informed = Object.values(signals).some(value => value !== undefined);
    const next: MarketItem = { ...(item ?? newMarketItem(crypto.randomUUID(), title, day)), name: title, ...signals, estimate,
      productId: productId || undefined, stage: pick<MarketItem['stage']>('stage')!, channelId: text(values, 'channelId'),
      ease: pick<NonNullable<MarketItem['ease']>>('ease'), license: pick<MarketItem['license']>('license')!, season: pick<NonNullable<MarketItem['season']>>('season'),
      checkedOn: informed ? text(values, 'checkedOn') || day : undefined, modelLink: modelLink || undefined, notes: text(values, 'notes') || undefined };
    setError('');
    if (await save({ ...data, market: item ? market.map(other => other.id === item.id ? next : other) : [...market, next] },
      item ? 'Produto atualizado.' : 'Produto adicionado ao Mercado.')) {
      onSaved(next.id);
      onClose();
    } else setError('Não foi possível salvar o produto. Tente novamente.');
  }

  return <CatalogDialog title={item ? 'Editar produto' : 'Novo produto'} onClose={onClose}>
    <form onSubmit={submitData(submit)}>
      <Field label="Produto" maxLength={160} required value={name} onChange={event => setName(event.target.value)} />
      <Select label="Peça do catálogo" value={productId} options={optional(products, 'Ainda não está no catálogo')} onChange={event => {
        const product = products.find(other => other.id === event.target.value);
        setProductId(event.target.value);
        if (product && !name.trim()) setName(product.name);
      }} />
      {productId ? <p className="field-hint">O custo e o tempo vêm da peça do catálogo, com os preços atuais dos insumos.</p> : <>
        <div className="fields">
          <Numeric label="Peso no fatiador (g)" name="grams" value={item?.estimate?.grams ?? ''} max={100000} required={false} />
          <Numeric label="Outros custos (R$)" name="extras" value={item?.estimate?.extras ?? ''} step={0.01} required={false} />
          <Numeric label="Horas de impressão" name="hours" value={item?.estimate ? Math.floor(item.estimate.minutes / 60) : ''} max={1600} step={1} required={false} />
          <Numeric label="Minutos" name="minutes" value={item?.estimate ? item.estimate.minutes % 60 : ''} max={59} step={1} required={false} />
        </div>
        <p className="field-hint">Valores de uma peça. O custo é estimado com filamento a R$ 130/kg, energia, desgaste da impressora e embalagem padrão. Mão de obra só entra se você somar em Outros custos.</p>
      </>}
      <div className="fields">
        <Select label="Vender em" name="channelId" defaultValue={item?.channelId ?? 'direct'} options={channels} />
        <Select label="Situação" name="stage" defaultValue={item?.stage ?? 'watching'} options={names(marketStages, marketStageNames)} />
        <Select label="Procura" name="demand" defaultValue={item?.demand ?? ''} options={optional(names(marketDemands, marketDemandNames))} />
        <Numeric label="Anúncios concorrentes" name="competitors" value={item?.competitors ?? ''} max={10000000} step={1} required={false} />
        <Numeric label="Tendência no Google (%)" name="trend" value={item?.trend ?? ''} min={-100} max={10000} required={false} />
        <Field label="Conferido em" name="checkedOn" type="date" max={day} defaultValue={item?.checkedOn ?? day} />
        <Select label="Produção" name="ease" defaultValue={item?.ease ?? ''} options={optional(names(marketEases, marketEaseNames))} />
        <Select label="Data comemorativa" name="season" defaultValue={item?.season ?? ''} options={optional(names(marketSeasons, marketSeasonNames), 'Vende o ano todo')} />
        <Select label="Licença do modelo" name="license" defaultValue={item?.license ?? 'unknown'} options={names(marketLicenses, marketLicenseNames)} />
        <Field label="Link do modelo 3D" name="modelLink" type="url" maxLength={500} defaultValue={item?.modelLink} />
      </div>
      <p className="field-hint">Tendência: compare o interesse de agora com o de 3 meses atrás. Queda usa sinal de menos.</p>
      <label className="publication-caption">Observações (opcional)<textarea name="notes" defaultValue={item?.notes} maxLength={1000} rows={2} /></label>
      {reload ? <div className="row"><p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button></div>
        : error && <p className="status error" role="alert">{error}</p>}
      <div className="row"><Submit busy={busy}>Salvar produto</Submit>
        {item && <Button disabled={busy} onClick={async () => {
          if (await save({ ...data, market: market.filter(other => other.id !== item.id) }, `${item.name} saiu do Mercado.`, undefined, { undoable: true })) {
            onSaved(null);
            onClose();
          }
        }}><Trash2 aria-hidden="true" /> Excluir</Button>}</div>
    </form>
  </CatalogDialog>;
}

function MarketImport({ data, busy, save, day, reload, onClose }: Context & { onClose: () => void }) {
  const [result, setResult] = useState<ReturnType<typeof importMarketPrices> | null>(null);
  const [error, setError] = useState('');

  async function read(file?: File) {
    setError('');
    setResult(null);
    if (!file) return;
    if (file.size > 1_000_000) return setError('O arquivo passa de 1 MB. Divida em partes menores.');
    try {
      const bytes = await file.arrayBuffer();
      let content: string;
      // Excel in Brazil may save CSV in the Windows encoding.
      try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { content = new TextDecoder('windows-1252').decode(bytes); }
      setResult(importMarketPrices(data.market ?? [], content, day));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível ler o arquivo.');
    }
  }

  return <CatalogDialog title="Importar preços" onClose={onClose}>
    <p>Use um arquivo CSV com as colunas {marketCsvColumns.join(', ')}. Só produto e preco são obrigatórios. Produtos com o mesmo nome recebem os preços e os novos são criados.</p>
    <Button size="small" onClick={() => void download('modelo-precos-mercado.csv', csv([marketCsvColumns,
      ['Organizador de baterias', 'Mercado Livre', 'Loja Exemplo', '39,90', displayDate(day), '']]), 'text/csv;charset=utf-8')}>
      <Download aria-hidden="true" /> Baixar modelo</Button>
    <form onSubmit={submitData(async () => {
      if (busy || !result?.added) return;
      if (await save({ ...data, market: result.market }, 'Preços importados.', undefined, { undoable: true })) onClose();
      else setError('Não foi possível salvar os preços. Tente novamente.');
    })}>
      <Field label="Arquivo CSV" type="file" accept=".csv,text/csv" onChange={event => void read(event.target.files?.[0])} />
      {result && <div role="status"><p>{result.added} {result.added === 1 ? 'preço novo' : 'preços novos'}, {result.created} {result.created === 1 ? 'produto novo' : 'produtos novos'}
        {result.repeated ? `, ${result.repeated} já registrados` : ''}.</p>
        {result.errors.length > 0 && <><p>{result.errors.length} {result.errors.length === 1 ? 'linha fica' : 'linhas ficam'} de fora:</p>
          <ul className="market-errors">{result.errors.slice(0, 8).map(line => <li key={line}>{line}</li>)}
            {result.errors.length > 8 && <li>e mais {result.errors.length - 8}</li>}</ul></>}</div>}
      {reload ? <div className="row"><p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar</Button></div>
        : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy || !result?.added}>Importar</Submit>
    </form>
  </CatalogDialog>;
}
