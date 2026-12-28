import { defaultDirect, FILAMENT_PRICE_PER_KG, withTax } from './catalog';
import { reviewCatalogPrice } from './catalog-review';
import type { Data, MarketItem, MarketPrice } from './data';
import { salePieces } from './finance';
import { money, searchKey } from './format';
import { marketSeasonNames, marketSeasons, marketSourceNames, type MarketSeason, type MarketSource } from './market-options';
import { defaultNuvemshop, nuvemshopRate } from './nuvemshop';
import { calculateProductionCosts, evaluateSale, profitPerPrintHour } from './pricing';
import { addDays } from './proposals';

/** Weight of each criterion in the score, in %. */
export const marketWeights = { demand: 30, margin: 25, competition: 20, ease: 15, trend: 10 } as const;
export type MarketCriterion = keyof typeof marketWeights;
export const marketCriteria = Object.keys(marketWeights) as MarketCriterion[];
export const marketCriterionNames: Record<MarketCriterion, string> = {
  demand: 'Demanda', margin: 'Margem', competition: 'Baixa concorrência', ease: 'Facilidade', trend: 'Tendência'
};

/** With less than this share of the weights informed, a score would be a guess. */
export const MINIMUM_COVERAGE = 60;
export const OPPORTUNITY_SCORE = 70;
export const RISING_TREND = 10;
/** Prices older than this no longer say what the market charges. */
export const PRICE_WINDOW_DAYS = 90;
export const STALE_AFTER_DAYS = 30;
/** How long before a date to start preparing its products. */
export const SEASON_LEAD_DAYS = 45;

const clamp = (value: number) => Math.min(100, Math.max(0, value));
const daysBetween = (from: string, until: string) =>
  Math.round((Date.parse(`${until}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Prices of one seller on one site belong together. Without a seller, only the same ad is the same competitor. */
const competitorKey = (price: MarketPrice) => price.seller ? `${price.source}:s:${searchKey(price.seller.trim())}`
  : price.link ? `${price.source}:l:${price.link}` : `id:${price.id}`;

export type Competitor = { key: string; latest: MarketPrice; previous?: MarketPrice; change: number | null };

/** The latest price of each competitor and how it changed since the one before, most recent first. */
export function marketCompetitors(prices: readonly MarketPrice[]): Competitor[] {
  const groups = new Map<string, MarketPrice[]>();
  for (const price of prices) {
    const key = competitorKey(price);
    groups.set(key, [...groups.get(key) ?? [], price]);
  }
  return [...groups].map(([key, list]) => {
    // Sorting is stable: of two prices on the same day, the one registered last is the latest.
    const [latest, previous] = [...list].reverse().sort((a, b) => b.date.localeCompare(a.date));
    return { key, latest, previous, change: previous ? (latest.price / previous.price - 1) * 100 : null };
  }).sort((a, b) => b.latest.date.localeCompare(a.latest.date));
}

/** What the market charges now: the median of each competitor's latest price, so one odd ad does not move it. */
export function referencePrice(prices: readonly MarketPrice[], day: string) {
  const since = addDays(day, -PRICE_WINDOW_DAYS);
  const values = marketCompetitors(prices).filter(({ latest }) => latest.date >= since)
    .map(({ latest }) => latest.price).sort((a, b) => a - b);
  if (!values.length) return null;
  const middle = values.length >> 1;
  const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return { median: Math.round(median * 100) / 100, lowest: values[0], highest: values.at(-1)!, count: values.length };
}

/** Fees and tax of selling in the item's channel; undefined when the channel is gone. */
function marketRate(channelId: string, data: Data) {
  const rate = channelId === 'direct' ? data.channels.find(item => item.id === 'direct') ?? defaultDirect
    : channelId === 'nuvemshop' ? nuvemshopRate(data.settings.nuvemshop ?? defaultNuvemshop, 'card')
    : data.channels.find(item => `custom:${item.id}` === channelId);
  return rate && withTax(rate, data.settings.taxRate);
}

/** Cost and printing time of one piece: the catalog piece at today's costs, else the weight and time estimate. */
export function marketProduction(item: MarketItem, data: Data) {
  const product = data.products.find(entry => entry.id === item.productId);
  if (product) {
    const review = reviewCatalogPrice(product, data);
    return { source: 'catalog' as const, cost: review.kind === 'ready' ? review.result.unitCost : product.cost / product.units,
      minutes: (product.inputs?.minutes ?? 0) / product.units };
  }
  if (!item.estimate) return null;
  const active = data.printers.filter(printer => !printer.archived);
  const printer = active.find(entry => entry.id === data.settings.defaultPrinterId) ?? active[0];
  if (!printer) return null;
  const { grams, minutes, extras = 0 } = item.estimate;
  const { cost } = calculateProductionCosts({ units: 1, hours: minutes / 60, printer, energy: data.settings.energy,
    materials: [{ grams, purge: 0, price: FILAMENT_PRICE_PER_KG }], labor: 0, waste: 0, extras,
    packaging: data.settings.defaultPackaging ?? 0, finishing: data.settings.defaultFinishing ?? 0 });
  return { source: 'estimate' as const, cost, minutes };
}

const demandScores = { low: 25, medium: 50, high: 75, 'very-high': 100 };
const easeScores = { easy: 100, medium: 60, hard: 25 };

/** Each criterion from 0 to 100; null when its data is missing. */
function criterionScores(item: MarketItem, margin: number | null): Record<MarketCriterion, number | null> {
  return {
    demand: item.demand ? demandScores[item.demand] : null,
    // 60% of margin or more is full marks.
    margin: margin === null ? null : clamp(margin / 60 * 100),
    // Every ten times more ads take a third of the marks: none is 100, a thousand is 0.
    competition: item.competitors === undefined ? null : clamp((1 - Math.log10(item.competitors + 1) / 3) * 100),
    ease: item.ease ? easeScores[item.ease] : null,
    // Stable interest is 50; +50% or more is 100.
    trend: item.trend === undefined ? null : clamp(50 + item.trend)
  };
}

export function analyzeMarketItem(item: MarketItem, data: Data, day: string) {
  const reference = referencePrice(item.prices, day);
  const production = marketProduction(item, data);
  const rate = marketRate(item.channelId, data);
  const sale = reference && production && rate ? evaluateSale(reference.median, 1, production.cost, rate, 0) : null;
  const perHour = sale && production ? profitPerPrintHour(sale.profit, production.minutes / 60) : null;
  const scores = criterionScores(item, sale?.margin ?? null);
  const known = marketCriteria.filter(key => scores[key] !== null);
  const coverage = known.reduce((sum, key) => sum + marketWeights[key], 0);
  const score = coverage < MINIMUM_COVERAGE ? null
    : Math.round(known.reduce((sum, key) => sum + marketWeights[key] * scores[key]!, 0) / coverage);
  const licensed = item.license === 'own' || item.license === 'commercial';
  const lastCheck = [item.checkedOn ?? '', ...item.prices.map(price => price.date)].sort().at(-1) || null;
  const active = item.stage !== 'dropped';
  return {
    item, reference, production, sale, perHour, scores, coverage, score, licensed, lastCheck,
    channelMissing: !rate, missing: marketCriteria.filter(key => scores[key] === null),
    stale: active && (!lastCheck || daysBetween(lastCheck, day) > STALE_AFTER_DAYS),
    rising: active && (item.trend ?? 0) >= RISING_TREND,
    /** Worth producing: a good score, a known profit and a model that may be sold. */
    opportunity: (item.stage === 'watching' || item.stage === 'testing') && licensed &&
      score !== null && score >= OPPORTUNITY_SCORE && sale !== null && sale.profit > 0
  };
}
export type MarketAnalysis = ReturnType<typeof analyzeMarketItem>;

/** What the linked catalog piece really sold, orders with several pieces included. */
export function marketResults(productId: string, data: Data) {
  const orders = new Map(data.orders.map(order => [order.id, order]));
  const total = { units: 0, revenue: 0, profit: 0, estimated: false };
  for (const sale of data.sales) {
    const order = sale.orderId ? orders.get(sale.orderId) : undefined;
    const pieces = order?.items ? salePieces(sale, order).filter((_, index) => order.items![index].productId === productId)
      : (order?.productId ?? sale.productId) === productId ? [sale] : [];
    for (const piece of pieces) {
      total.units += piece.units;
      total.revenue += piece.revenue;
      total.profit += piece.revenue - piece.cost - piece.fees;
      if (sale.estimated) total.estimated = true;
    }
  }
  return total;
}

const iso = (year: number, month: number, date: number) => new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10);
/** The nth given weekday (0 is Sunday) of a month. */
function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return iso(year, month, 1 + (weekday - first + 7) % 7 + (nth - 1) * 7);
}

/** Easter Sunday (Gregorian calendar, Meeus/Jones/Butcher). */
function easter(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return iso(year, Math.floor(n / 31), n % 31 + 1);
}

export function seasonDate(season: MarketSeason, year: number): string {
  switch (season) {
    case 'back-to-school': return iso(year, 2, 1);
    case 'carnival': return addDays(easter(year), -47);
    case 'women': return iso(year, 3, 8);
    case 'easter': return easter(year);
    case 'mothers': return nthWeekday(year, 5, 0, 2);
    case 'valentines': return iso(year, 6, 12);
    case 'june': return iso(year, 6, 24);
    case 'fathers': return nthWeekday(year, 8, 0, 2);
    case 'children': return iso(year, 10, 12);
    case 'aparecida': return iso(year, 10, 12);
    case 'teachers': return iso(year, 10, 15);
    case 'halloween': return iso(year, 10, 31);
    case 'black-friday': return addDays(nthWeekday(year, 11, 4, 4), 1);
    case 'christmas': return iso(year, 12, 25);
  }
}

/** The next time each date comes, closest first. */
export function upcomingSeasons(day: string) {
  const year = Number(day.slice(0, 4));
  return marketSeasons.map(season => {
    const thisYear = seasonDate(season, year);
    const date = thisYear >= day ? thisYear : seasonDate(season, year + 1);
    const daysLeft = daysBetween(day, date);
    return { season, name: marketSeasonNames[season], date, daysLeft, prepareOn: addDays(date, -SEASON_LEAD_DAYS),
      preparing: daysLeft <= SEASON_LEAD_DAYS };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** The Mercado part of the attention list. */
export function marketNotices(data: Data, day: string) {
  const notices: { id: string; severity: 'medium' | 'low'; version?: string; title: string; detail: string }[] = [];
  const items = (data.market ?? []).filter(item => item.stage !== 'dropped');
  if (!items.length) return notices;
  const analyses = items.map(item => analyzeMarketItem(item, data, day));
  for (const { item, score, sale, perHour, opportunity } of analyses) {
    if (opportunity) notices.push({ id: `market-opportunity-${item.id}`, severity: 'medium', title: `Oportunidade: ${item.name}`,
      detail: `Nota ${score} · lucro de ${money(sale!.profit)} por peça${perHour === null ? '' : ` · ${money(perHour)} por hora`}` });
    for (const { latest, change, key } of marketCompetitors(item.prices)) {
      if (change === null || change > -10 || daysBetween(latest.date, day) > 14) continue;
      notices.push({ id: `market-drop-${item.id}-${key}`.slice(0, 400), severity: 'low', version: latest.id,
        title: `Concorrente baixou o preço: ${item.name}`,
        detail: `${latest.seller ?? marketSourceNames[latest.source]} está em ${money(latest.price)} (${Math.round(change)}%)` });
    }
  }
  for (const { season, name, date, daysLeft, preparing } of upcomingSeasons(day)) {
    const chosen = items.filter(item => item.season === season);
    if (!preparing || !chosen.length) continue;
    notices.push({ id: `market-season-${season}`, severity: 'medium', version: date,
      title: daysLeft ? `${name} em ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}` : `${name} é hoje`,
      detail: `Prepare: ${chosen.slice(0, 3).map(item => item.name).join(', ')}${chosen.length > 3 ? ` e mais ${chosen.length - 3}` : ''}` });
  }
  const stale = analyses.filter(entry => entry.stale).length;
  if (stale) notices.push({ id: 'market-stale', severity: 'low', version: String(stale),
    title: stale === 1 ? '1 produto do Mercado sem conferência recente' : `${stale} produtos do Mercado sem conferência recente`,
    detail: `Atualize preços e procura: os dados têm mais de ${STALE_AFTER_DAYS} dias.` });
  return notices;
}

/** Searches that open ready on each site, to check the product by hand. */
export function marketSearches(name: string) {
  const query = encodeURIComponent(name.trim());
  const slug = encodeURIComponent(searchKey(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  return [
    { name: 'Mercado Livre', url: `https://lista.mercadolivre.com.br/${slug}` },
    { name: 'Shopee', url: `https://shopee.com.br/search?keyword=${query}` },
    { name: 'Google Trends', url: `https://trends.google.com.br/trends/explore?geo=BR&q=${query}` },
    { name: 'MakerWorld', url: `https://makerworld.com/en/search/models?keyword=${query}` },
    { name: 'Printables', url: `https://www.printables.com/search/models?q=${query}` }
  ];
}

export const newMarketItem = (id: string, name: string, day: string): MarketItem =>
  ({ id, name, stage: 'watching', createdOn: day, channelId: 'direct', license: 'unknown', prices: [] });

/** Splits a CSV file with ; or , between columns, quotes included. */
function csvRows(content: string) {
  const source = content.replace(/^\uFEFF/, '');
  const header = source.split(/\r?\n/, 1)[0];
  const separator = header.includes(';') ? ';' : ',';
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (char === separator) { rows.at(-1)!.push(cell); cell = ''; }
    else if (char === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); }
    else cell += char;
  }
  rows.at(-1)!.push(cell);
  return rows.map(row => row.map(value => value.trim())).filter(row => row.some(Boolean));
}

/** 39,90 · R$ 1.234,56 · 39.90 · 1.234 (thousands, as written in Brazil). */
function csvPrice(value: string) {
  const plain = value.replace(/^R\$\s*/i, '').trim();
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(plain)) return Number(plain.replace(/\./g, '').replace(',', '.'));
  return /^\d+([.,]\d{1,2})?$/.test(plain) ? Number(plain.replace(',', '.')) : NaN;
}

function csvDate(value: string, day: string) {
  if (!value) return day;
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const date = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : value;
  const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T12:00:00Z`) : NaN;
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date && date <= day ? date : null;
}

const csvSources: Record<string, MarketSource> = { mercadolivre: 'mercadolivre', ml: 'mercadolivre', shopee: 'shopee', elo7: 'elo7', instagram: 'instagram' };
export const marketCsvColumns = ['produto', 'fonte', 'vendedor', 'preco', 'data', 'link'];

/**
 * Adds the prices of a CSV file to the products with the same name, creating the ones that are missing.
 * Rows with a problem are left out and listed; a price already registered is not repeated.
 */
export function importMarketPrices(items: readonly MarketItem[], content: string, day: string, newId: () => string = () => crypto.randomUUID()) {
  const [header = [], ...rows] = csvRows(content);
  const columns = header.map(name => searchKey(name).replace(/[^a-z]/g, ''));
  const column = (name: string) => columns.indexOf(name);
  if (column('produto') < 0 || column('preco') < 0) throw new Error('O arquivo precisa ter as colunas produto e preco. Baixe o modelo para ver o formato.');
  const market = items.map(item => ({ ...item, prices: [...item.prices] }));
  const byName = new Map(market.map(item => [searchKey(item.name.trim()), item]));
  const errors: string[] = [];
  let added = 0, created = 0, repeated = 0;
  rows.forEach((row, index) => {
    const value = (name: string) => row[column(name)] ?? '';
    const fail = (reason: string) => { errors.push(`Linha ${index + 2}: ${reason}`); };
    const name = value('produto');
    if (!name || name.length > 160) return fail('nome do produto vazio ou longo demais');
    const price = csvPrice(value('preco'));
    if (!(price > 0) || price > 1e9) return fail(`preço inválido (${value('preco').slice(0, 20) || 'vazio'})`);
    const date = csvDate(value('data'), day);
    if (!date) return fail(`data inválida ou futura (${value('data').slice(0, 20)})`);
    const link = value('link');
    if (link && (!/^https?:\/\/\S+$/i.test(link) || link.length > 500)) return fail('link inválido');
    const seller = value('vendedor');
    if (seller.length > 160) return fail('nome do vendedor longo demais');
    const entry: MarketPrice = { id: newId(), date, price, source: csvSources[searchKey(value('fonte')).replace(/[^a-z0-9]/g, '')] ?? 'other',
      ...(seller ? { seller } : {}), ...(link ? { link } : {}) };
    let item = byName.get(searchKey(name));
    if (!item) {
      item = newMarketItem(newId(), name, day);
      byName.set(searchKey(name), item);
      market.push(item);
      created++;
    }
    const same = item.prices.some(other => other.date === date && other.price === price && other.source === entry.source &&
      searchKey(other.seller ?? '') === searchKey(seller) && (other.link ?? '') === link);
    if (same) { repeated++; return; }
    item.prices.push(entry);
    added++;
  });
  return { market, added, created, repeated, errors };
}
