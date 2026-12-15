import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type QuoteInputs, type Supply } from '../src/data.ts';
import { makePricingInput } from '../src/catalog.ts';
import { calculateQuote } from '../src/pricing.ts';
import { latestSupplyPurchase, sameFilament, supplyPurchaseUnitCost, supplySnapshot, supplyStock, totalSupplyCost } from '../src/supplies.ts';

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

test('parte das compras estimadas e usa a contagem física como saldo inicial da auditoria', () => {
  assert.deepEqual(supplyStock(ring), { quantity: 200, count: undefined });
  const count = { id: 'count-1', date: '2026-12-04', quantity: 75, previousQuantity: 200, purchaseCount: 2, note: 'Consumo' };
  const audited = parseData({ ...initial(), supplies: [{ ...ring, stockCounts: [count] }] }).supplies[0];
  assert.deepEqual(supplyStock(audited), { quantity: 75, count });
  assert.equal(supplyPurchaseUnitCost(latestSupplyPurchase(audited)!), 0.25);
  const corrected = { ...count, id: 'count-2', quantity: 0, previousQuantity: 75 };
  assert.equal(supplyStock({ ...audited, stockCounts: [count, corrected] }).quantity, 0);
});

test('soma compras posteriores e evita duplicar compras já incluídas na contagem', () => {
  const count = { id: 'count-1', date: '2026-12-03', quantity: 60, previousQuantity: 200, purchaseCount: 2 };
  const audited = { ...ring, stockCounts: [count] };
  assert.equal(supplyStock(audited).quantity, 60);
  const historical = { id: 'old', date: '2026-12-02', quantity: 15, total: 2 };
  const included = { id: 'included', date: '2026-12-03', quantity: 30, total: 4, includedInCountId: count.id };
  const sameDay = { id: 'same-day', date: '2026-12-03', quantity: 12, total: 4 };
  const later = { id: 'later', date: '2026-12-04', quantity: 8, total: 2 };
  const purchases = [...ring.purchases, historical, included, sameDay, later];
  assert.equal(supplyStock({ ...audited, purchases }).quantity, 80);
  const clean = parseData(JSON.parse(JSON.stringify({ ...initial(), supplies: [{ ...audited, purchases }] })));
  assert.equal(supplyStock(clean.supplies[0]).quantity, 80);
});

test('rolos comprados antes da pesagem, mas registrados depois dela, entram no saldo', () => {
  const white: Supply = { id: 'white', name: 'PLA Branco', filamentType: 'pla', rollWeight: 1000,
    purchases: [{ id: 'p1', date: '2026-11-10', quantity: 1000, total: 130 }],
    stockCounts: [{ id: 'c1', date: '2026-12-07', quantity: 620, previousQuantity: 1000, purchaseCount: 1 }] };
  const bought = (date: string, flags = {}) => ({ ...white, purchases: [...white.purchases, { id: 'p2', date, quantity: 2000, total: 240, ...flags }] });
  assert.equal(supplyStock(bought('2026-12-08')).quantity, 2620, 'comprado depois da pesagem');
  assert.equal(supplyStock(bought('2026-12-05', { addedAfterCountId: 'c1' })).quantity, 2620, 'data real anterior, registrado depois');
  assert.equal(supplyStock(bought('2026-12-07')).quantity, 2620, 'mesmo dia, ainda fora da balança');
  assert.equal(supplyStock(bought('2026-12-07', { includedInCountId: 'c1' })).quantity, 620, 'mesmo dia, já na balança');
  assert.equal(supplyStock(bought('2026-12-05')).quantity, 620, 'compra antiga já contada na pesagem');
  const saved = parseData(JSON.parse(JSON.stringify({ ...initial(), supplies: [bought('2026-12-05', { addedAfterCountId: 'c1' })] })));
  assert.equal(supplyStock(saved.supplies[0]).quantity, 2620, 'a marca sobrevive ao salvar');
  // A new weighing covers the purchase: the flag of an older count no longer adds anything.
  const reweighed = bought('2026-12-05', { addedAfterCountId: 'c1' });
  reweighed.stockCounts = [...reweighed.stockCounts!, { id: 'c2', date: '2026-12-08', quantity: 2500, previousQuantity: 2620, purchaseCount: 2 }];
  assert.equal(supplyStock(reweighed).quantity, 2500);
});

test('reconhece a mesma cor ao cadastrar filamento novo', () => {
  const supplies: Supply[] = [
    { id: 'black', name: 'PLA Preto Voolt', filamentType: 'pla', purchases: [] },
    { id: 'petg', name: 'PETG Branco', filamentType: 'petg', purchases: [] },
    { id: 'ring', name: 'Argola', purchases: [] }
  ];
  assert.equal(sameFilament(supplies, '  pla preto  voolt ', 'pla')?.exact, true);
  assert.equal(sameFilament(supplies, 'PLA Preto Voolt', 'petg')?.supply.id, 'black', 'mesmo nome é sempre o mesmo item');
  const reordered = sameFilament(supplies, 'Voolt Preto', 'pla');
  assert.equal(reordered?.supply.id, 'black');
  assert.equal(reordered?.exact, false);
  assert.equal(sameFilament(supplies, 'Filamento Branco', 'petg')?.supply.id, 'petg');
  assert.equal(sameFilament(supplies, 'PLA Branco', 'pla'), null, 'outro material');
  assert.equal(sameFilament(supplies, 'PLA Preto', 'pla'), null, 'sem a marca pode ser outro rolo');
  assert.equal(sameFilament(supplies, 'Argola', 'pla'), null, 'só filamentos: outro insumo com o nome é barrado ao salvar');
});
