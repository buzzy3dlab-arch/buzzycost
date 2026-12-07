import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Data, type Order, type QuoteInputs, type Supply } from '../src/data.ts';
import { syncOrders } from '../src/order-sync.ts';
import { itemsTitle, orderItems, spreadTotal, withItems } from '../src/orders.ts';
import { orderPrintMinutes } from '../src/print-queue.ts';
import { approveProposal, combineSeeds, proposalMessage, proposalTotal, quickProposal } from '../src/proposals.ts';
import { orderStockNeeds, planFilamentGrams, saleSupplyNeeds, supplyStock } from '../src/supplies.ts';

const day = '2026-12-07';
const at = '2026-12-07T10:00:00.000Z';
const inputs = (minutes: number, grams: number, type: 'pla' | 'petg' = 'pla'): QuoteInputs => ({
  printerId: 'creality-hi', channelId: 'direct', minutes, materials: [{ grams, purge: 2 }],
  filament: { type, pricePerKg: 120 },
  labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
});
const pricing = { cost: 10, rate: { fee: 0, fixed: 0, confirmed: true }, minimumMargin: 30 };
const roll = (id: string, type: 'pla' | 'petg', grams = 1000): Supply => ({
  id, name: `${type.toUpperCase()} ${id}`, filamentType: type, minimum: 300,
  purchases: [{ id: `c-${id}`, date: '2026-12-01', quantity: grams, total: 120 }]
});

test('soma várias peças num orçamento e divide o desconto entre elas na encomenda', () => {
  const seed = combineSeeds([
    { name: 'Chaveiro', units: 10, unitPrice: 7.5, productId: 'chaveiro', productionPlan: { units: 10, inputs: inputs(100, 50) }, pricing },
    { name: 'Vaso', units: 1, unitPrice: 45, productionPlan: { units: 1, inputs: inputs(240, 120, 'petg') }, pricing: { ...pricing, cost: 20 } }
  ]);
  assert.equal(seed.name, 'Chaveiro + Vaso');
  assert.equal(seed.units, 11);
  assert.equal(seed.pricing.cost, 30);
  const proposal = { ...quickProposal(initial(), seed, 'Ana', day, 'p1'), total: 110 };
  assert.equal(proposalTotal({ ...proposal, total: undefined }), 120);
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify({ ...initial(), proposals: [proposal] }))));
  assert.match(proposalMessage(proposal, { depositPercent: 0 }), /• Chaveiro · 10 un\. · R\$\s?75,00\n• Vaso · 1 un\. · R\$\s?45,00[\s\S]+Total com desconto: R\$\s?110,00/);

  const approved = approveProposal({ ...initial(), proposals: [{ ...proposal, description: 'Chaveiros azuis' }] }, 'p1', 'o1', at)!;
  const order = approved.orders[0];
  assert.equal(order.status, 'file');
  assert.equal(order.notes, 'Chaveiros azuis');
  assert.deepEqual(order.items?.map(item => item.total), [68.75, 41.25]);
  assert.equal(order.total, 110);
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify(approved))));
});

test('divide totais em centavos exatos', () => {
  assert.deepEqual(spreadTotal([10, 10, 10], 10), [3.33, 3.33, 3.34]);
  assert.deepEqual(spreadTotal([0, 0], 5), [5, 0]);
  assert.equal(itemsTitle([{ name: 'A' }, { name: 'B' }, { name: 'C' }]), 'A + 2 peças');
});

test('encomenda com várias peças soma tempo, insumos, filamento e custo da venda', () => {
  const base: Order = { id: 'o', name: 'x', units: 1, total: 0, status: 'queued', updatedAt: at, payments: [] };
  const order = withItems(base, [
    { id: 'a', name: 'Chaveiro', units: 20, total: 150, productionPlan: { units: 10, inputs: inputs(100, 50) } },
    { id: 'b', name: 'Vaso', units: 1, total: 45, productionPlan: { units: 1, inputs: inputs(240, 120, 'petg') } }
  ]);
  assert.equal(order.name, 'Chaveiro + Vaso');
  assert.equal(order.total, 195);
  assert.equal(order.units, 21);
  assert.equal(orderItems(order).length, 2);
  const data: Data = { ...initial(), orders: [order], supplies: [roll('pla', 'pla'), roll('petg', 'petg')] };
  assert.equal(orderPrintMinutes(order, data), 440);
  assert.deepEqual([...orderStockNeeds(order, data.supplies)], [['pla', 104], ['petg', 122]]);
  assert.deepEqual([...orderStockNeeds({ ...order, filamentId: 'petg' }, data.supplies)], [['petg', 226]]);

  const printing = { ...data, orders: [{ ...order, status: 'printing' as const }] };
  const synced = syncOrders(data, printing, day, (() => { let n = 0; return () => `id-${++n}`; })()).data;
  assert.equal(supplyStock(synced.supplies[0]).quantity, 896);
  assert.equal(supplyStock(synced.supplies[1]).quantity, 878);
  const delivered = syncOrders(synced, { ...synced, orders: [{ ...synced.orders[0], status: 'delivered' }] }, day).data;
  const sale = delivered.sales[0];
  assert.equal(sale.revenue, 195);
  assert.ok(sale.cost > 0);
  assert.equal(sale.estimated, true);
  const back = syncOrders(delivered, { ...delivered, orders: [{ ...delivered.orders[0], status: 'queued' }] }, day).data;
  assert.equal(supplyStock(back.supplies[0]).quantity, 1000);
  assert.equal(withItems(order, [order.items![0]]).items, undefined);
});

test('venda manual de peça do catálogo também desconta o filamento', () => {
  assert.equal(planFilamentGrams({ units: 2, inputs: inputs(10, 30) }, 5), 80);
  const product = { id: 'v', name: 'Vaso', channel: 'Venda direta', units: 1, cost: 10, price: 30, fees: 0, estimated: false,
    taxPending: false, date: day, inputs: inputs(60, 100) };
  assert.deepEqual([...saleSupplyNeeds({ units: 2, productId: 'v' }, [product], [roll('pla', 'pla')])], [['pla', 204]]);
  assert.deepEqual([...saleSupplyNeeds({ units: 2, productId: 'v' }, [product], [])], []);
});

test('com várias cores do mesmo tipo, não desconta de um rolo qualquer: espera a escolha', async () => {
  const { filamentFor, rollToChoose, orderFilamentGrams } = await import('../src/supplies.ts');
  const { supplyShortages } = await import('../src/attention.ts');
  const verde = { ...roll('verde', 'pla', 100), name: 'PLA Verde Velvet' };
  const branco = { ...roll('branco', 'pla'), name: 'PLA Branco' };
  const order: Order = { id: 'jesus', name: 'Mini Jesus', units: 1, total: 30, status: 'queued', updatedAt: at, payments: [],
    productionPlan: { units: 1, inputs: inputs(60, 300) } };
  const supplies = [verde, branco, roll('petg', 'petg')];
  // Nenhum rolo escolhido: nenhum é reservado nem descontado, e não aparece "faltam insumos" por causa do verde.
  assert.equal(filamentFor(supplies, 'pla'), undefined);
  assert.deepEqual([...orderStockNeeds(order, supplies)], []);
  assert.equal(supplyShortages({ ...initial(), orders: [order], supplies }).size, 0);
  assert.deepEqual(rollToChoose(order, supplies), { type: 'pla' });
  assert.equal(orderFilamentGrams(order), 302);
  // Escolhido o branco, desconta só dele.
  assert.equal(rollToChoose({ ...order, filamentId: 'branco' }, supplies), null);
  assert.deepEqual([...orderStockNeeds({ ...order, filamentId: 'branco' }, supplies)], [['branco', 302]]);
  // Um único rolo do tipo continua automático.
  assert.equal(filamentFor([branco, roll('petg', 'petg')], 'pla')?.id, 'branco');
  assert.equal(rollToChoose(order, [branco]), null);

  // Encomenda já em produção sem rolo: escolher o rolo depois dá a baixa nele.
  const data: Data = { ...initial(), orders: [{ ...order, status: 'printing' }], supplies };
  const picked = syncOrders(data, { ...data, orders: [{ ...data.orders[0], filamentId: 'branco' }] }, day).data;
  assert.equal(supplyStock(picked.supplies[1]).quantity, 698);
  assert.equal(supplyStock(picked.supplies[0]).quantity, 100);

  // Venda manual: desconta do rolo escolhido na venda.
  const product = { id: 'p', name: 'Mini Jesus', channel: 'Direta', units: 1, cost: 10, price: 30, fees: 0, estimated: false, taxPending: false,
    date: day, inputs: inputs(60, 300) };
  const sale = { id: 's', name: 'Mini Jesus', units: 2, revenue: 60, cost: 20, fees: 0, date: day, productId: 'p' };
  assert.deepEqual([...saleSupplyNeeds(sale, [product], supplies)], []);
  assert.deepEqual([...saleSupplyNeeds({ ...sale, filamentId: 'branco' }, [product], supplies)], [['branco', 604]]);
});

test('escolher o rolo certo devolve o filamento descontado por engano', () => {
  const verde = { ...roll('verde', 'pla'), name: 'PLA Verde Velvet',
    consumptions: [{ id: 'erro', date: day, orderId: 'jesus', quantity: 302, note: 'Mini Jesus' }] };
  const order: Order = { id: 'jesus', name: 'Mini Jesus', units: 1, total: 30, status: 'printing', updatedAt: at, payments: [],
    productionPlan: { units: 1, inputs: inputs(60, 300) } };
  const data: Data = { ...initial(), orders: [order], supplies: [verde, roll('branco', 'pla')] };
  assert.equal(supplyStock(verde).quantity, 698);
  // Ao escolher o rolo certo na encomenda, o verde recebe de volta e a baixa sai do branco.
  const next = syncOrders(data, { ...data, orders: [{ ...order, filamentId: 'branco' }] }, day).data;
  assert.equal(supplyStock(next.supplies[0]).quantity, 1000);
  assert.equal(supplyStock(next.supplies[1]).quantity, 698);
});
