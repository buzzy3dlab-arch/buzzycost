import assert from 'node:assert/strict';
import test from 'node:test';
import { attentionItems } from '../src/attention.ts';
import { initial, parseData, type Data, type MarketItem } from '../src/data.ts';
import { analyzeMarketItem, importMarketPrices, marketCompetitors, marketResults, newMarketItem, referencePrice, upcomingSeasons } from '../src/market.ts';
import { seasonDate } from '../supabase/functions/market-radar/seasons.ts';
import { syncOrders } from '../src/order-sync.ts';

const day = '2026-12-10';
const price = (id: string, value: number, extra: Partial<MarketItem['prices'][number]> = {}) =>
  ({ id, date: '2026-12-01', source: 'shopee' as const, price: value, ...extra });
const item = (extra: Partial<MarketItem> = {}): MarketItem => ({ ...newMarketItem('m1', 'Organizador', day), ...extra });
const good = item({ estimate: { grams: 50, minutes: 60 }, demand: 'very-high', competitors: 0, ease: 'easy', trend: 50, license: 'own', checkedOn: day, prices: [price('p1', 50)] });

test('dados antigos sem Mercado continuam válidos e o Mercado sobrevive ao salvar', () => {
  assert.equal(parseData(initial()).market, undefined);
  const data = { ...initial(), market: [good] };
  assert.deepEqual(parseData(syncOrders(initial(), data, day).data).market, [good]);
  assert.throws(() => parseData({ ...initial(), market: [{ ...good, prices: [price('p1', 0)] }] }));
});

test('preço de mercado é a mediana do último preço de cada concorrente recente', () => {
  const prices = [price('a', 40, { seller: 'Loja A', date: '2026-11-01' }), price('b', 30, { seller: 'loja a' }),
    price('c', 50), price('d', 500), price('e', 1, { date: '2026-01-01' })];
  assert.deepEqual(referencePrice(prices, day), { median: 50, lowest: 30, highest: 500, count: 3 });
  const known = marketCompetitors(prices).find(entry => entry.previous);
  assert.equal(known?.latest.id, 'b');
  assert.equal(Math.round(known!.change!), -25);
  assert.equal(referencePrice([prices[4]], day), null);
  // Two prices on the same day: the one registered last counts.
  assert.equal(marketCompetitors([price('x', 10, { seller: 'A' }), price('y', 12, { seller: 'A' })])[0].latest.id, 'y');
});

test('lucro por hora desconta custo, taxa do canal e imposto', () => {
  const data: Data = { ...initial(), settings: { ...initial().settings, taxRate: 6 },
    channels: [{ id: 'sp', name: 'Shopee', fee: 14, fixed: 4, confirmed: true }] };
  const result = analyzeMarketItem({ ...good, channelId: 'custom:sp', estimate: { grams: 50, minutes: 120 } }, data, day);
  // 50 g at 130/kg + 2 h at 150 W and R$ 1/kWh + 2 h of a R$ 3000 printer that lasts 5000 h.
  assert.ok(Math.abs(result.production!.cost - (6.5 + 0.3 + 1.2)) < 1e-9);
  assert.equal(result.sale!.fees, 14);
  assert.ok(Math.abs(result.sale!.profit - 28) < 1e-9);
  assert.ok(Math.abs(result.perHour! - 14) < 1e-9);
  assert.equal(analyzeMarketItem({ ...good, channelId: 'custom:gone' }, data, day).channelMissing, true);
});

test('nota segue os pesos e não aparece com poucos dados', () => {
  const full = analyzeMarketItem(good, initial(), day);
  assert.equal(full.score, 100);
  assert.equal(full.opportunity, true);
  assert.equal(analyzeMarketItem({ ...good, demand: 'low' }, initial(), day).score, 78); // 100 - 30 × 0,75 = 77,5
  const partial = analyzeMarketItem(item({ demand: 'very-high', competitors: 0 }), initial(), day);
  assert.equal(partial.coverage, 50);
  assert.equal(partial.score, null);
});

test('licença, prejuízo e descarte impedem a oportunidade', () => {
  for (const change of [{ license: 'unknown' }, { license: 'personal' }, { stage: 'dropped' }, { prices: [price('p', 2)] }] as Partial<MarketItem>[]) {
    assert.equal(analyzeMarketItem({ ...good, ...change }, initial(), day).opportunity, false);
  }
});

test('resultado real conta a peça em vendas avulsas e em encomendas com várias peças', () => {
  const order = { id: 'o1', name: 'Kit', units: 3, total: 90, status: 'delivered' as const, updatedAt: '2026-12-01T10:00:00.000Z',
    items: [{ id: 'i1', productId: 'x', name: 'X', units: 1, total: 30 }, { id: 'i2', name: 'Y', units: 2, total: 60 }] };
  const data: Data = { ...initial(), orders: [order], sales: [
    { id: 's1', name: 'Kit', units: 3, revenue: 90, cost: 30, fees: 0, date: day, orderId: 'o1' },
    { id: 's2', name: 'X', units: 2, revenue: 50, cost: 20, fees: 5, date: day, productId: 'x' }] };
  assert.deepEqual(marketResults('x', data), { units: 3, revenue: 80, profit: 45, estimated: false });
});

test('datas comemorativas móveis e virada do ano', () => {
  assert.equal(seasonDate('easter', 2026), '2026-04-05');
  assert.equal(seasonDate('easter', 2027), '2027-03-28');
  assert.equal(seasonDate('carnival', 2026), '2026-02-17');
  assert.equal(seasonDate('mothers', 2026), '2026-05-10');
  assert.equal(seasonDate('fathers', 2026), '2026-08-09');
  assert.equal(seasonDate('black-friday', 2026), '2026-11-27');
  const next = upcomingSeasons('2026-12-26');
  assert.equal(next[0].date, '2027-02-01');
  assert.equal(next.find(entry => entry.season === 'christmas')?.date, '2027-12-25');
  assert.equal(upcomingSeasons('2026-12-25')[0].daysLeft, 0);
});

test('avisos: oportunidade, queda de preço, data chegando e dados antigos', () => {
  const market = [{ ...good, season: 'christmas' as const, prices: [price('p0', 60, { seller: 'A', date: '2026-11-01' }), price('p1', 50, { seller: 'A' })] },
    { ...item({ checkedOn: '2026-10-01' }), id: 'm2', name: 'Parado' }];
  const ids = attentionItems({ ...initial(), market }, day).filter(entry => entry.page === 'market').map(entry => entry.id);
  assert.deepEqual(ids.sort(), ['market-drop-m1-shopee:s:a', 'market-opportunity-m1', 'market-season-christmas', 'market-stale']);
});

test('importa CSV do Excel, junta pelo nome, ignora repetidos e aponta erros', () => {
  let id = 0;
  const file = '\uFEFFProduto;Fonte;Vendedor;Preço;Data;Link\r\n' +
    'organizador;Mercado Livre;"Loja ""X""; Ltda";R$ 1.234,56;01/12/2026;\r\n' +
    'Novo;ML;;39.90;;https://exemplo.com/1\r\nNovo;ML;;abc;;\r\nNovo;ML;;10;31/02/2026;\r\nNovo;ML;;10;;javascript:alert(1)\r\n';
  const first = importMarketPrices([item()], file, day, () => `n${id++}`);
  assert.deepEqual([first.added, first.created, first.repeated, first.errors.length], [2, 1, 0, 3]);
  assert.equal(first.market[0].prices[0].price, 1234.56);
  assert.equal(first.market[0].prices[0].seller, 'Loja "X"; Ltda');
  assert.equal(first.market[0].prices[0].source, 'mercadolivre');
  parseData({ ...initial(), market: first.market });
  const again = importMarketPrices(first.market, file, day, () => `n${id++}`);
  assert.deepEqual([again.added, again.repeated], [0, 2]);
  assert.throws(() => importMarketPrices([], 'nome;valor\nA;1', day), /produto e preco/);
});
