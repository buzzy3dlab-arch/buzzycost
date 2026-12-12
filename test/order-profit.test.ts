import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Order, type OrderProfitReview } from '../src/data.ts';
import { calculateOrderProfit, prepareOrderProfit, savedOrderProfit } from '../src/order-profit.ts';

const data = initial();
const order: Order = { id: 'encomenda', name: 'Suporte', units: 3, total: 59.99,
  status: 'ready', updatedAt: '2026-12-03T11:00:00.000Z' };
const review: OrderProfitReview = {
  units: 3, printer: data.printers[0], energy: 1, rate: { name: 'Venda direta', fee: 7, fixed: 1, confirmed: true },
  inputs: {
    printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 100, purge: 0 }],
    filament: { type: 'pla', pricePerKg: 130 }, labor: 4, packaging: 2, finishing: 1.2, extras: 3,
    waste: 25, target: 99, mode: 'margin', discount: 50
  }
};

test('calcula lucro sobre o valor total combinado e cobra a tarifa fixa uma vez', () => {
  const result = calculateOrderProfit(order, review);
  assert.equal(result.revenue, 59.99);
  assert.equal(result.cost.toFixed(2), '31.10');
  assert.equal(result.fees, 5.2);
  assert.equal(result.profit.toFixed(2), '23.69');
  assert.equal(result.meetsMargin, false);
  assert.equal(calculateOrderProfit({ ...order, total: 0 }, review).profit.toFixed(2), '-32.10');
});

test('aproveita o plano original e ajusta peso, tempo, mão de obra e outros custos do lote à quantidade', () => {
  const inputs = { ...review.inputs, materials: [{ grams: 120, purge: 8 }] };
  const planned = { ...order, productId: 'suporte', productionPlan: { units: 2, inputs } };
  const draft = prepareOrderProfit(planned, data);
  assert.equal(draft.grams, 192);
  assert.equal(draft.minutes, 180);
  assert.equal(draft.channelId, 'direct');
  assert.equal(draft.scaled, true);
  // Lot of 2 sold as 3: the lot's hand labor and other costs follow the pieces too.
  assert.equal(draft.inputs?.labor, 6);
  assert.equal(draft.inputs?.extras, 4.5);
  assert.equal(draft.inputs?.packaging, 2, 'embalagem já é por peça');
  assert.equal(prepareOrderProfit(order, data).grams, undefined);
  assert.equal(prepareOrderProfit(order, data).minutes, undefined);
});

test('mantém a conferência após recarregar e pede revisão quando a quantidade muda', () => {
  const stored = parseData(JSON.parse(JSON.stringify({ ...data, orders: [{ ...order, profitReview: review }] })));
  const saved = stored.orders[0];
  assert.equal(savedOrderProfit(saved)?.profit.toFixed(2), '23.69');
  assert.equal(savedOrderProfit({ ...saved, total: 65 })?.profit.toFixed(2), '28.35');
  assert.equal(savedOrderProfit({ ...saved, units: 4 }), null);
  const initialReview = prepareOrderProfit({ ...saved, units: 4 }, data);
  // The check was for 3 pieces: weight and time follow the new quantity of 4.
  assert.equal(initialReview.grams, 133.3333);
  assert.equal(initialReview.minutes, 160);
  assert.equal(initialReview.scaled, true);
});
