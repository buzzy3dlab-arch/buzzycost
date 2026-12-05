import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type QuoteInputs, type Supply } from '../src/data.ts';
import { makePricingInput } from '../src/catalog.ts';
import { calculateQuote } from '../src/pricing.ts';
import { latestSupplyPurchase, supplyPurchaseUnitCost, supplySnapshot, totalSupplyCost } from '../src/supplies.ts';

const ring: Supply = { id: 'ring', name: 'Argola de chaveiro', purchases: [
  { id: '1', date: '2026-12-03', quantity: 100, total: 25 },
  { id: '2', date: '2026-12-01', quantity: 100, total: 20 }
] };
const bag: Supply = { id: 'bag', name: 'Sacola', purchases: [{ id: '3', date: '2026-12-03', quantity: 10, total: 8 }] };
const inputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 100, purge: 0 }],
  labor: 0, packaging: 0, extras: 0, waste: 20, mode: 'margin', target: 55, discount: 0
};

test('usa a compra mais recente e preserva a precisão de um insumo de poucos centavos', () => {
  assert.equal(latestSupplyPurchase(ring)?.id, '1');
  const latest = { id: '4', date: '2026-12-03', quantity: 300, total: 1 };
  const result = latestSupplyPurchase({ ...ring, purchases: [...ring.purchases, latest] });
  assert.equal(result, latest);
  assert.equal(supplyPurchaseUnitCost(latest), 1 / 300);
  assert.equal(totalSupplyCost([{ ...supplySnapshot(ring, latest), quantity: 300 }], 1), 1);
});

test('soma os insumos por peça e por lote no CMV sem aumentar a reserva de impressão', () => {
  const supplies = [
    { ...supplySnapshot(ring, ring.purchases[0]), quantity: 2 },
    { ...supplySnapshot(bag, bag.purchases[0]), basis: 'lot' as const }
  ];
  const data = initial();
  const without = calculateQuote(makePricingInput(inputs, 10, data.printers[0], 1, data.channels[0]));
  const withSupplies = calculateQuote(makePricingInput({ ...inputs, supplies }, 10, data.printers[0], 1, data.channels[0]));
  assert.equal(withSupplies.supplyCost, 5.8);
  assert.equal((withSupplies.cost - without.cost).toFixed(2), '5.80');
  assert.equal(withSupplies.reserve, without.reserve);
  assert.ok(withSupplies.unitSale > without.unitSale);
  assert.throws(() => calculateQuote(makePricingInput({ ...inputs, supplies: [{ ...supplies[0], quantity: 0 }] },
    10, data.printers[0], 1, data.channels[0])), /quantidade válida/);
});

test('preserva o custo usado na cotação e aceita backups anteriores', () => {
  const data = initial();
  const { supplies: _old, ...previous } = data;
  assert.deepEqual(parseData(previous).supplies, []);
  const use = supplySnapshot(ring, ring.purchases[0]);
  const restored = parseData(JSON.parse(JSON.stringify({ ...data, supplies: [
    { ...ring, purchases: [...ring.purchases, { id: '5', date: '2026-12-04', quantity: 100, total: 30 }] }
  ], products: [
    { id: 'product', name: 'Chaveiro', channel: 'Venda direta', date: '2026-12-03', units: 1, cost: 5, price: 15,
      fees: 0, estimated: true, taxPending: true, inputs: { ...inputs, supplies: [use] } }
  ] })));
  assert.equal(restored.products[0].inputs?.supplies?.[0].unitCost, 0.25);
  const latest = latestSupplyPurchase(restored.supplies[0]);
  assert.ok(latest);
  assert.equal(supplyPurchaseUnitCost(latest), 0.30);
});
