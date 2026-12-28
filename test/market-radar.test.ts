import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData } from '../src/data.ts';
import { analyzeMarketItem, newMarketItem } from '../src/market.ts';
import { marketDemands, marketEases, marketSeasons } from '../src/market-options.ts';
import { favoriteTrend, linkSource, parseRadarRun, radarSummary, withRadar } from '../src/market-radar.ts';
import { radarRequest, readRadar } from '../supabase/functions/market-radar/core.ts';

const trend = (name: string, extra = {}) => ({ name, reason: 'Entre os mais vendidos', demand: 'high', direction: 'rising', ease: 'easy', season: null,
  price: 39.9, links: ['https://www.shopee.com.br/item?id=1&utm_source=x'], ...extra });
const response = (answer: unknown) => ({ status: 'completed', output: [
  { type: 'web_search_call', action: { type: 'search', sources: [{ type: 'url', url: 'https://shopee.com.br/item?id=1' }] } },
  { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer), annotations: [{ url: 'https://loja.com.br/' }] }] }] });
const row = (id: number, result: unknown, created_at = '2026-12-21T12:00:00+00:00') => parseRadarRun({ id, created_at, status: 'done', result: JSON.parse(JSON.stringify(result)) })!;

test('o radar descarta link inventado, favorito desconhecido e produto repetido', () => {
  const result = readRadar(response({ trends: [trend('Organizador'), trend('organizador'), trend('Inventado', { links: ['https://falso.com/a'] }),
    trend('Perigoso', { links: ['javascript:alert(1)'] })],
  favorites: [{ id: 'm1', price: 25.555, seller: 'Loja', link: 'https://loja.com.br', demand: null, note: '' }, { id: 'outro', price: 1, link: 'https://loja.com.br' }],
  stores: [{ name: 'Falsa', reason: '', link: 'https://falso.com' }] }), [{ id: 'm1', name: 'Vaso' }]);
  assert.deepEqual(result.trends.map(entry => entry.name), ['Organizador']);
  assert.deepEqual(result.favorites.map(entry => [entry.id, entry.price]), [['m1', 25.56]]);
  assert.equal(result.stores.length, 0);
  assert.ok(row(1, result), 'o app lê o que o servidor grava');
  assert.throws(() => readRadar(response({ trends: [] }), []), /fonte verificável/);
  assert.throws(() => readRadar({ status: 'incomplete' }, []), /não terminou/);
});

test('o servidor usa as mesmas opções do app e envia só nomes', () => {
  const request = radarRequest('m', [{ id: 'm1', name: 'Vaso' }], ['Chaveiro'], '2026-12-28');
  const fields = JSON.parse(JSON.stringify(request.text.format.schema)).properties.trends.items.properties;
  assert.deepEqual(fields.demand.enum, [...marketDemands]);
  assert.deepEqual(fields.ease.enum, [...marketEases]);
  assert.deepEqual(fields.season.enum, [...marketSeasons, null]);
  assert.equal(request.input[1].content, '{"favoritos":[{"id":"m1","name":"Vaso"}],"nomes_da_rodada_anterior":["Chaveiro"]}');
});

test('preço do radar entra no cálculo sem alterar o produto salvo, e excluído não volta', () => {
  const item = { ...newMarketItem('m1', 'Vaso', '2026-12-01'), demand: 'low' as const, checkedOn: '2026-12-01' };
  const run = row(7, { trends: [], stores: [], favorites: [{ id: 'm1', link: 'https://produto.mercadolivre.com.br/x', price: 50, demand: 'high', note: '' }] });
  const [merged] = withRadar([item], [run]);
  assert.equal(analyzeMarketItem(merged, initial(), '2026-12-22').reference?.median, 50);
  assert.deepEqual([merged.prices[0].source, merged.demand, merged.checkedOn], ['mercadolivre', 'high', '2026-12-21']);
  assert.equal(item.prices.length, 0);
  assert.equal(withRadar([{ ...item, ignoredPrices: ['radar-7'] }], [run])[0].prices.length, 0);
  assert.equal(withRadar([{ ...item, checkedOn: '2026-12-22' }], [run])[0].demand, 'low', 'o que a pessoa conferiu depois vale mais');
  assert.equal(linkSource('https://falsoshopee.com.br/x'), 'other');
});

test('mostra o que é novo desde a pesquisa anterior e favorita um produto válido', () => {
  const found = (names: string[]) => ({ trends: names.map(name => ({ ...trend(name), season: undefined })), favorites: [], stores: [] });
  const runs = [row(3, found(['Vaso', 'Luminária'])), row(2, found(['vaso'])), parseRadarRun({ id: 4, created_at: '2026-12-22', status: 'running' })!];
  const summary = radarSummary(runs);
  assert.deepEqual([summary.latest.id, summary.running, [...summary.fresh]], [3, true, ['Luminária']]);
  assert.equal(radarSummary([]).latest, undefined);
  assert.equal(radarSummary([runs[0]]).fresh.size, 0);
  const item = favoriteTrend(summary.latest.result!.trends[1], summary.latest, 'n1', 'p1');
  assert.equal(parseData({ ...initial(), market: [item] }).market![0].license, 'unknown');
  assert.equal(item.prices[0].price, 39.9);
});
