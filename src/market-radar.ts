import * as z from 'zod/mini';
import type { MarketItem, MarketPrice } from './data';
import { searchKey } from './format';
import { newMarketItem } from './market';
import { marketDemands, marketEases, marketSeasons, type MarketSource } from './market-options';

const short = z.string().check(z.minLength(1), z.maxLength(160));
const note = z.string().check(z.maxLength(300));
const link = z.string().check(z.maxLength(500), z.regex(/^https?:\/\/\S+$/i));
const price = z.optional(z.number().check(z.positive(), z.lte(1e6)));
const resultSchema = z.object({
  trends: z.array(z.object({ name: short, search: z.optional(short), evidence: z.optional(z.enum(['sales', 'popularity'])), reason: note, links: z.array(link), demand: z.enum(marketDemands),
    direction: z.enum(['rising', 'stable', 'falling']), ease: z.optional(z.enum(marketEases)), season: z.optional(z.enum(marketSeasons)), price,
    photo: z.optional(z.object({ url: z.string().check(z.maxLength(1000), z.regex(/^https:\/\/\S+$/)), source: link })) })),
  favorites: z.array(z.object({ id: short, link, price, seller: z.optional(short), demand: z.optional(z.enum(marketDemands)), note })),
  stores: z.array(z.object({ name: short, reason: note, link }))
});
const usageSchema = z.object({ usage: z.object({ cost: z.number().check(z.gte(0)) }) });
export type RadarResult = z.infer<typeof resultSchema>;
export type RadarTrend = RadarResult['trends'][number];
export type RadarRun = { id: number; date: string; status: 'running' | 'done' | 'failed'; error?: string; result?: RadarResult;
  /** About how much the search cost, in US$. */
  cost?: number };

const brazilDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** A row of the radar table; null when it is not in a shape this version knows. */
export function parseRadarRun(row: Record<string, unknown>): RadarRun | null {
  const created = new Date(String(row.created_at));
  const { status } = row;
  if (Number.isNaN(created.getTime()) || (status !== 'running' && status !== 'done' && status !== 'failed')) return null;
  const usage = z.safeParse(usageSchema, row.result);
  const run: RadarRun = { id: Number(row.id), date: brazilDay.format(created), status, ...(row.error ? { error: String(row.error) } : {}),
    ...(usage.success ? { cost: usage.data.usage.cost } : {}) };
  if (status !== 'done') return run;
  const parsed = z.safeParse(resultSchema, row.result);
  return parsed.success ? { ...run, result: parsed.data } : null;
}

const sites: [RegExp, MarketSource][] = [[/(^|\.)mercadoli[vb]re\.com/, 'mercadolivre'], [/(^|\.)shopee\.com/, 'shopee'],
  [/(^|\.)elo7\.com/, 'elo7'], [/(^|\.)instagram\.com$/, 'instagram']];
export function linkSource(url: string): MarketSource {
  try {
    const { hostname } = new URL(url);
    return sites.find(([site]) => site.test(hostname))?.[1] ?? 'other';
  } catch {
    return 'other';
  }
}
export const isRadarPrice = (id: string) => id.startsWith('radar-');

/**
 * The favorites with what the radar found for them. It is only added for the calculations and the screen:
 * the saved product keeps just what the person typed, and the prices they rejected stay out.
 */
export function withRadar(items: readonly MarketItem[], runs: readonly RadarRun[]): MarketItem[] {
  const oldestFirst = [...runs].sort((a, b) => a.id - b.id);
  return items.map(item => {
    const prices: MarketPrice[] = [];
    let { demand, checkedOn } = item;
    for (const run of oldestFirst) {
      const found = run.result?.favorites.find(entry => entry.id === item.id);
      if (!found) continue;
      const id = `radar-${run.id}`;
      if (found.price && !item.ignoredPrices?.includes(id)) prices.push({ id, date: run.date, source: linkSource(found.link), price: found.price,
        link: found.link, ...(found.seller ? { seller: found.seller } : {}) });
      if (found.demand && (!checkedOn || run.date > checkedOn)) {
        demand = found.demand;
        checkedOn = run.date;
      }
    }
    return prices.length || checkedOn !== item.checkedOn ? { ...item, demand, checkedOn, prices: [...item.prices, ...prices] } : item;
  });
}

/** The latest finished search, which of its products are new since the one before, and the search going on. */
export function radarSummary(runs: readonly RadarRun[]) {
  const [latest, before] = runs.filter(run => run.result).sort((a, b) => b.id - a.id);
  const old = new Set(before?.result!.trends.map(trend => searchKey(trend.name)));
  const newest = [...runs].sort((a, b) => b.id - a.id)[0];
  return { latest, running: newest?.status === 'running', failure: newest?.status === 'failed' ? newest.error ?? 'Erro desconhecido.' : undefined,
    
    /** Spent in the month of the newest search, failed ones included. */
    monthCost: runs.filter(run => run.date.slice(0, 7) === newest?.date.slice(0, 7)).reduce((sum, run) => sum + (run.cost ?? 0), 0),
    fresh: new Set(before ? latest.result!.trends.map(trend => trend.name).filter(name => !old.has(searchKey(name))) : []) };
}

/** The product's name in English, for the sites of 3D models, when the radar found it. */
export function modelName(name: string, runs: readonly RadarRun[]) {
  return [...runs].sort((a, b) => b.id - a.id).flatMap(run => run.result?.trends ?? [])
    .find(trend => trend.search && searchKey(trend.name) === searchKey(name))?.search ?? name;
}

const modelPage = /^https:\/\/(www\.)?(makerworld\.com|printables\.com)\/(\S*\/)?models?\/\d+/i;

/** Follows a product the radar found. The license stays to be checked, a page of a 3D model is kept as the model, and the price seen goes in as a first price. */
export function favoriteTrend(trend: RadarTrend, run: RadarRun, id: string, priceId: string): MarketItem {
  const modelLink = trend.links.find(entry => modelPage.test(entry));
  return { ...newMarketItem(id, trend.name, run.date), ...(modelLink ? { modelLink } : {}), demand: trend.demand, checkedOn: run.date,
    ...(trend.ease ? { ease: trend.ease } : {}), ...(trend.season ? { season: trend.season } : {}),
    ...(trend.reason ? { notes: `Radar: ${trend.reason}` } : {}),
    prices: trend.price ? [{ id: priceId, date: run.date, source: linkSource(trend.links[0]), price: trend.price, link: trend.links[0] }] : [] };
}
