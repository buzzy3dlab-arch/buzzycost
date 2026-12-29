import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData } from '../src/data.ts';
import { analyzeMarketItem, modelSearches, newMarketItem } from '../src/market.ts';
import { marketDemands, marketEases, marketSeasons } from '../src/market-options.ts';
import { favoriteTrend, linkSource, modelName, parseRadarRun, radarSummary, withRadar } from '../src/market-radar.ts';
import { radarRequest, radarUsage, readRadar } from '../supabase/functions/market-radar/core.ts';
import { nextSeasons, seasons } from '../supabase/functions/market-radar/seasons.ts';

const day = '2026-12-28';

const trend = (name: string, extra = {}) => ({ name, printed: true, evidence: 'sales', reason: 'Entre os mais vendidos', demand: 'high', direction: 'rising', ease: 'easy', season: null,
  price: 39.9, links: ['https://www.shopee.com.br/item?id=1&utm_source=x'], ...extra });
const response = (answer: unknown) => ({ status: 'completed', output: [
  { type: 'web_search_call', action: { type: 'search', sources: [{ type: 'url', url: 'https://shopee.com.br/item?id=1' }] } },
  { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer), annotations: [{ url: 'https://loja.com.br/' }] }] }] });
const row = (id: number, result: unknown, created_at = '2026-12-21T12:00:00+00:00') => parseRadarRun({ id, created_at, status: 'done', result: JSON.parse(JSON.stringify(result)) })!;

test('o radar descarta link inventado, favorito desconhecido e produto repetido', () => {
  const result = readRadar(response({ trends: [trend('Organizador'), trend('organizador'), trend('Inventado', { links: ['https://falso.com/a'] }),
    trend('Perigoso', { links: ['javascript:alert(1)'] })],
  favorites: [{ id: 'm1', price: 25.555, seller: 'Loja', link: 'https://loja.com.br', demand: null, note: '' }, { id: 'outro', price: 1, link: 'https://loja.com.br' }],
  stores: [{ name: 'Falsa', reason: '', link: 'https://falso.com' }] }), [{ id: 'm1', name: 'Vaso' }], day);
  assert.deepEqual(result.trends.map(entry => entry.name), ['Organizador']);
  assert.deepEqual(result.favorites.map(entry => [entry.id, entry.price]), [['m1', 25.56]]);
  assert.equal(result.stores.length, 0);
  assert.ok(row(1, result), 'o app lê o que o servidor grava');
  assert.deepEqual(readRadar(response({ trends: [] }), [], day).trends, []);
  assert.throws(() => readRadar({ status: 'incomplete' }, [], day), /não terminou/);
});

test('o servidor usa as mesmas opções do app e envia só nomes', () => {
  const request = radarRequest('m', [{ id: 'm1', name: 'Vaso' }], ['Chaveiro'], '2026-12-28');
  const fields = JSON.parse(JSON.stringify(request.text.format.schema)).properties.trends.items.properties;
  assert.deepEqual(fields.demand.enum, [...marketDemands]);
  assert.deepEqual(fields.ease.enum, [...marketEases]);
  assert.deepEqual([...seasons], [...marketSeasons]);
  assert.deepEqual(fields.season.enum, ['back-to-school', 'carnival', null]);
  assert.deepEqual(nextSeasons('2026-12-25', 0), [{ season: 'christmas', date: '2026-12-25' }]);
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

test('só fica o que tem prova, na época certa e sem uma loja dominar', () => {
  const shop = (name: string, extra = {}) => trend(name, { links: ['https://loja.com.br/'], ...extra });
  const result = readRadar(response({ favorites: [], stores: [], trends: [shop('A'), shop('B', { evidence: 'popularity' }), shop('C'),
    trend('Mochila', { printed: false }), trend('Só catálogo', { evidence: 'none' }), trend('Presépio', { season: 'christmas' }), trend('Porta-lápis', { season: 'back-to-school' }), trend('D'), trend('E')] }), [], day);
  assert.deepEqual(result.trends.map(entry => entry.name), ['A', 'B', 'Porta-lápis', 'D', 'E']);
  assert.deepEqual(result.discarded.map(entry => [entry.name, entry.why]), [['C', 'site'], ['Mochila', 'not-3d'], ['Só catálogo', 'evidence'], ['Presépio', 'season']]);
});

test('custo soma buscas e texto, inclusive de pesquisa que falhou', () => {
  const answer = { usage: { input_tokens: 200_000, output_tokens: 10_000 }, output: [{ type: 'web_search_call', action: { type: 'search' } },
    { type: 'web_search_call', action: { type: 'open_page' } }] };
  const usage = radarUsage(answer, 'gpt-6-luna');
  assert.deepEqual(usage, { searches: 1, input: 200_000, output: 10_000, cost: 0.035 });
  assert.equal('cost' in radarUsage(answer, 'outro'), false);
  const failed = parseRadarRun({ id: 9, created_at: '2026-12-28T12:00:00Z', status: 'failed', error: 'x', result: { usage } })!;
  assert.ok(Math.abs(radarSummary([failed, { ...failed, id: 8 }]).monthCost - 0.07) < 1e-9);
});

test('foto só entra quando veio da busca: a escolhida pela IA ou a que a legenda confirma', () => {
  const image = (url: string, caption: string | null, thumbnail: string | null = null) => ({ type: 'image_result', image_url: url, thumbnail_url: thumbnail,
    source_website_url: 'https://loja.com.br/p', caption });
  const answer = response({ favorites: [], stores: [], trends: [trend('Vaso canelado', { photo: 'https://img.com/a.jpg' }), trend('Suporte para tablet'),
    trend('Porta-lápis', { photo: 'https://inventada.com/x.jpg' }), trend('Lápis', { links: ['https://makerworld.com/en/models/582403-pencil'] }),
    trend('Copo', { links: ['https://www.mercadolivre.com.br/copo/up/MLBU2963145655'] }), trend('Lixo', { links: ['https://shopee.com.br/list/Lixo'] })] }) as { output: object[] };
  answer.output.push({ type: 'web_search_call', action: { type: 'search' }, results: [image('https://img.com/a.jpg', null, 'https://img.com/a-min.jpg'),
    image('http://img.com/sem-https.jpg', 'Porta-lápis'), image('https://img.com/b.jpg', 'Suporte de Tablet impresso em 3D'),
    { ...image('https://img.com/c.jpg', 'Pencil holder'), source_website_url: 'https://makerworld.com/pt/models/582403' },
    { ...image('https://img.com/d.jpg', null), source_website_url: 'https://www.mercadolivre.com.br/x/up/MLBU2963145655?a=1' },
    { ...image('https://img.com/e.jpg', null), source_website_url: 'https://shopee.com.br/list/Lixo' }],
    });
  answer.output.push({ type: 'web_search_call', action: { type: 'search', sources: ['https://makerworld.com/en/models/582403-pencil',
    'https://www.mercadolivre.com.br/copo/up/MLBU2963145655', 'https://shopee.com.br/list/Lixo'].map(url => ({ url })) } });
  const { trends } = readRadar(answer, [], day);
  assert.deepEqual(trends.map(entry => entry.photo?.url), ['https://img.com/a-min.jpg', 'https://img.com/b.jpg', undefined, 'https://img.com/c.jpg', 'https://img.com/d.jpg', undefined]);
  assert.equal('search_content_types' in radarRequest('m', [], [], day, false).tools[0], false);
});

test('modelo 3D: busca em inglês e guarda a página do modelo no favorito', () => {
  const page = 'https://makerworld.com/en/models/582403-pencil';
  const answer = response({ favorites: [], stores: [], trends: [trend('Porta-lápis', { search: 'pencil holder', links: [page] }), trend('Vaso', { links: ['https://shopee.com.br/item?id=1'] })] }) as { output: object[] };
  answer.output.push({ type: 'web_search_call', action: { type: 'open_page', url: page } });
  const run = parseRadarRun({ id: 1, created_at: '2026-12-28T12:00:00Z', status: 'done', result: JSON.parse(JSON.stringify(readRadar(answer, [], day))) })!;
  assert.equal(modelName('porta-lápis', [run]), 'pencil holder');
  assert.equal(modelName('Vaso', [run]), 'Vaso');
  assert.deepEqual(modelSearches('pencil holder').map(site => site.url), ['https://makerworld.com/en/search/models?keyword=pencil%20holder',
    'https://www.printables.com/search/models?q=pencil%20holder']);
  const [pencil, vase] = run.result!.trends.map(entry => favoriteTrend(entry, run, 'a', 'b'));
  assert.equal(pencil.modelLink, page);
  assert.equal(vase.modelLink, undefined);
});
