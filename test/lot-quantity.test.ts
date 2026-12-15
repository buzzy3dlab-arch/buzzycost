import assert from 'node:assert/strict';
import test from 'node:test';
import { makePricingInput, scaleQuoteInputs } from '../src/catalog.ts';
import { catalogSaleEstimate } from '../src/catalog-review.ts';
import { initial, parseData, type Data, type Order, type Product, type QuoteInputs } from '../src/data.ts';
import { prepareOrderProfit } from '../src/order-profit.ts';
import { syncOrders } from '../src/order-sync.ts';
import { calculateProductionCosts, calculateQuote } from '../src/pricing.ts';
import { orderPrintMinutes } from '../src/print-queue.ts';
import { approveProposal, proposalSeed, proposalTotal } from '../src/proposals.ts';
import { orderStockNeeds, productNeeds, readyStocks, supplyStock } from '../src/supplies.ts';

// A piece always printed 70 at a time and sold in smaller quantities (the Mini Jesus case).
const base = initial();
const printer = base.printers[0];
const inputs: QuoteInputs = {
  printerId: printer.id, channelId: 'direct', minutes: 700, materials: [{ grams: 700, purge: 0, supplyId: 'roll' }],
  filament: { type: 'pla', pricePerKg: 100 }, labor: 35, packaging: 0.5, extras: 7, waste: 10, mode: 'margin', target: 50, discount: 0,
  supplies: [{ supplyId: 'ring', name: 'Argola', unitCost: 0.2, basis: 'piece', quantity: 1 },
    { supplyId: 'bag', name: 'Saco', unitCost: 5, basis: 'lot', quantity: 1 }]
};
const lot = calculateQuote(makePricingInput(inputs, 70, printer, base.settings.energy, { fee: 0, fixed: 0 }));
const product: Product = { id: 'jesus', name: 'Mini Jesus 3.8', channel: 'Venda direta', units: 70, cost: lot.cost, price: lot.unitSale,
  fees: lot.fees, estimated: false, taxPending: false, date: '2026-12-01', inputs };
const data: Data = parseData({ ...base, products: [product], supplies: [
  { id: 'roll', name: 'PLA Branco', filamentType: 'pla', rollWeight: 1000, purchases: [{ id: 'p1', date: '2026-12-01', quantity: 5000, total: 500 }] },
  { id: 'ring', name: 'Argola', purchases: [{ id: 'p2', date: '2026-12-01', quantity: 500, total: 100 }] },
  { id: 'bag', name: 'Saco', purchases: [{ id: 'p3', date: '2026-12-01', quantity: 10, total: 50 }] }] });
let sequence = 0;
const newId = () => `id-${++sequence}`;
const lotCost = (units: number) => calculateProductionCosts({
  ...makePricingInput(scaleQuoteInputs(inputs, 70, units), units, printer, base.settings.energy, { fee: 0, fixed: 0 }), waste: 0 }).cost;

test('o lote se ajusta a outra quantidade: peso, tempo, mão de obra e outros custos acompanham as peças', () => {
  const part = scaleQuoteInputs(inputs, 70, 28);
  assert.equal(part.materials[0].grams, 280);
  assert.equal(part.minutes, 280);
  assert.equal(part.labor, 14);
  assert.equal(part.extras, 2.8);
  assert.equal(part.packaging, 0.5, 'embalagem já é por peça');
  assert.deepEqual(part.supplies?.map(use => use.quantity), [1, 1], 'argola por peça; o saco do lote continua inteiro');
  assert.equal(scaleQuoteInputs(inputs, 70, 70), inputs);
  assert.equal(scaleQuoteInputs(inputs, 70, 140).labor, 70);
});

test('encomenda de 28 peças de um lote de 70: valor, baixa, fila e custo da venda proporcionais', () => {
  const order: Order = { id: 'o', name: product.name, productId: product.id, units: 28, total: Math.round(product.price * 28 * 100) / 100,
    status: 'queued', updatedAt: '2026-12-10T10:00:00.000Z', payments: [], productionPlan: { units: 70, inputs } };
  assert.equal(order.total, 154);
  assert.deepEqual(Object.fromEntries(orderStockNeeds(order, data.supplies)), { roll: 280, ring: 28, bag: 1 });
  assert.equal(orderPrintMinutes(order, data), 280);

  const withOrder = { ...data, orders: [order] };
  const printing = syncOrders(withOrder, { ...withOrder, orders: [{ ...order, status: 'printing' }] }, '2026-12-10', newId).data;
  assert.deepEqual(printing.supplies.map(supply => supplyStock(supply).quantity), [4720, 472, 9]);
  const delivered = syncOrders(printing, { ...printing, orders: [{ ...order, status: 'delivered' }] }, '2026-12-11', newId).data;
  const [sale] = delivered.sales;
  assert.equal(sale.revenue, 154);
  // Before, the hand labor and other costs of all 70 pieces went into a sale of 28.
  assert.equal(sale.cost, Math.round(lotCost(28) * 100) / 100);
  assert.ok(sale.cost < Math.round(lotCost(70) * 28 / 70 * 100) / 100 + 5.01, 'no máximo o saco do lote acima do proporcional');

  const suggestion = prepareOrderProfit(order, data);
  assert.equal(suggestion.grams, 280);
  assert.equal(suggestion.minutes, 280);
  assert.equal(suggestion.inputs?.labor, 14);
  assert.equal(suggestion.inputs?.extras, 2.8);
});

test('orçamento do catálogo em outra quantidade vira encomenda com o plano do lote', () => {
  const seed = proposalSeed(product, { cost: lot.cost, rate: { fee: 0, fixed: 0, confirmed: true }, minimumMargin: 40 });
  assert.equal(seed.units, 70);
  const { pricing: _pricing, ...reference } = seed;
  const proposal = { ...reference, units: 28, id: 'q', customer: 'Ana', issuedOn: '2026-12-10', validUntil: '2026-12-15', dueDate: '2026-12-20' };
  assert.equal(proposalTotal(proposal), 154);
  const approved = approveProposal({ ...data, proposals: [proposal] }, 'q', 'o2', '2026-12-10T10:00:00.000Z')!;
  const order = approved.orders[0];
  assert.equal(order.units, 28);
  assert.equal(order.total, 154);
  assert.equal(order.productionPlan?.units, 70);
  assert.deepEqual(Object.fromEntries(orderStockNeeds(order, data.supplies)), { roll: 280, ring: 28, bag: 1 });
});

test('venda manual de 28 peças: custo por peça do lote e taxa do canal sobre o valor vendido', () => {
  const direct = catalogSaleEstimate(product, 28, 154, data);
  assert.equal(direct.cost, Math.round(lot.cost / 70 * 28 * 100) / 100);
  assert.equal(direct.fees, 0);
  const shop = { ...data, channels: [...data.channels, { id: 'feira', name: 'Feira', fee: 10, fixed: 2, confirmed: true }] };
  const onShop = { ...product, inputs: { ...inputs, channelId: 'custom:feira' } };
  assert.equal(catalogSaleEstimate(onShop, 28, 154, shop).fees, 17.4, '10% de 154 + R$ 2 uma vez');
  assert.equal(catalogSaleEstimate(onShop, 28, 140, shop).fees, 16, 'a taxa acompanha o valor combinado');
  assert.deepEqual(Object.fromEntries(productNeeds(product.id, 28, data.products, data.supplies)), { roll: 280, ring: 28, bag: 1 });
});

test('lote de 70 para pronta-entrega e encomenda de 28 tirada das prontas', () => {
  const withRun = { ...data, stockRuns: [{ id: 'run', productId: product.id, name: product.name, units: 70, date: '2026-12-09' }] };
  assert.equal(readyStocks(withRun).get(product.id), 70);
  const order: Order = { id: 'o3', name: product.name, productId: product.id, units: 28, readyUnits: 28, total: 154, status: 'ready',
    updatedAt: '2026-12-10T10:00:00.000Z', payments: [], productionPlan: { units: 70, inputs } };
  const withOrder = { ...withRun, orders: [order] };
  assert.equal(readyStocks(withOrder).get(product.id), 42);
  assert.equal(orderStockNeeds(order, data.supplies).size, 0, 'peças prontas não descontam filamento de novo');
  assert.equal(orderPrintMinutes(order, withOrder), 0);
});

test('mudar a quantidade de uma encomenda já em produção ajusta a baixa; várias peças somam certo', () => {
  const order: Order = { id: 'o4', name: product.name, productId: product.id, units: 28, total: 154, status: 'printing',
    updatedAt: '2026-12-10T10:00:00.000Z', payments: [], productionPlan: { units: 70, inputs } };
  const empty = { ...data, orders: [] };
  const started = syncOrders(empty, { ...data, orders: [order] }, '2026-12-10', newId).data;
  assert.equal(supplyStock(started.supplies[0]).quantity, 4720);
  const more = syncOrders(started, { ...started, orders: [{ ...order, units: 35, total: 192.5 }] }, '2026-12-10', newId).data;
  assert.equal(supplyStock(more.supplies[0]).quantity, 4650, '35 peças = 350 g');
  assert.equal(supplyStock(more.supplies[1]).quantity, 465);
  const fewer = syncOrders(more, { ...more, orders: [{ ...order, units: 10, total: 55 }] }, '2026-12-10', newId).data;
  assert.equal(supplyStock(fewer.supplies[0]).quantity, 4900, 'devolve o que sobrou');
  assert.equal(supplyStock(fewer.supplies[2]).quantity, 9, 'o saco do lote continua um só');

  const kit: Order = { ...order, id: 'o5', units: 28, total: 254, productId: undefined, productionPlan: undefined, items: [
    { id: 'a', name: product.name, productId: product.id, units: 28, total: 154, productionPlan: { units: 70, inputs } },
    { id: 'b', name: 'Base', units: 2, total: 100, productionPlan: { units: 1, inputs: { ...inputs, minutes: 30, materials: [{ grams: 50, purge: 0, supplyId: 'roll' }], supplies: [] } } }] };
  assert.deepEqual(Object.fromEntries(orderStockNeeds(kit, data.supplies)), { roll: 380, ring: 28, bag: 1 });
  assert.equal(orderPrintMinutes(kit, data), 340);
});
