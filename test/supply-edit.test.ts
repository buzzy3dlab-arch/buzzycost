import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, type Supply } from '../src/data.ts';
import { canDeletePurchase, deletePurchase, supplyReferences, supplyStock } from '../src/supplies.ts';

const supply: Supply = { id: 'ring', name: 'Argola', purchases: [
  { id: 'c1', date: '2026-12-01', quantity: 10, total: 5 },
  { id: 'c2', date: '2026-12-03', quantity: 5, total: 3 }
], stockCounts: [{ id: 'k', date: '2026-12-02', quantity: 8, previousQuantity: 10, purchaseCount: 1 }] };

test('exclui só as compras registradas depois da última contagem', () => {
  assert.equal(canDeletePurchase(supply, 'c1'), false);
  assert.equal(canDeletePurchase(supply, 'c2'), true);
  assert.equal(supplyStock(supply).quantity, 13);
  assert.equal(supplyStock(deletePurchase(supply, 'c2')).quantity, 8);
  assert.throws(() => deletePurchase(supply, 'c1'), /contagem/);
  assert.equal(canDeletePurchase({ ...supply, stockCounts: undefined }, 'c1'), true);
});

test('conta as cotações e encomendas em aberto que usam o insumo', () => {
  const use = { supplyId: 'ring', name: 'Argola', unitCost: 0.5, basis: 'piece' as const, quantity: 1 };
  const inputs = { printerId: 'creality-hi', channelId: 'direct', minutes: 60, materials: [{ grams: 10, purge: 0 }],
    labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin' as const, target: 55, discount: 0, supplies: [use] };
  const data = { ...initial(),
    products: [{ id: 'p', name: 'Chaveiro', channel: 'Venda direta', units: 1, cost: 1, price: 5, fees: 0, estimated: false,
      taxPending: false, date: '2026-12-01', inputs }],
    orders: [
      { id: 'o1', name: 'Chaveiro', units: 2, total: 10, status: 'queued' as const, updatedAt: '2026-12-01T00:00:00.000Z',
        productionPlan: { units: 1, inputs } },
      { id: 'o2', name: 'Chaveiro', units: 2, total: 10, status: 'delivered' as const, updatedAt: '2026-12-01T00:00:00.000Z',
        productionPlan: { units: 1, inputs } }
    ] };
  assert.deepEqual(supplyReferences(data, 'ring'), { products: 1, openOrders: 1 });
  assert.deepEqual(supplyReferences(data, 'bag'), { products: 0, openOrders: 0 });
});

test('um filamento conta como usado pela cor da cotação e pelo rolo escolhido na encomenda', () => {
  const inputs = { printerId: 'creality-hi', channelId: 'direct', minutes: 60, materials: [{ grams: 10, purge: 0, supplyId: 'preto' }],
    labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin' as const, target: 55, discount: 0 };
  const at = '2026-12-01T00:00:00.000Z';
  const data = { ...initial(),
    products: [{ id: 'p', name: 'Vaso', channel: 'Venda direta', units: 1, cost: 1, price: 5, fees: 0, estimated: false,
      taxPending: false, date: '2026-12-01', inputs }],
    orders: [
      { id: 'o1', name: 'Vaso', units: 1, total: 5, status: 'printing' as const, updatedAt: at, productionPlan: { units: 1, inputs } },
      { id: 'o2', name: 'Avulso', units: 1, total: 5, status: 'queued' as const, updatedAt: at, filamentId: 'branco' }
    ] };
  assert.deepEqual(supplyReferences(data, 'preto'), { products: 1, openOrders: 1 });
  assert.deepEqual(supplyReferences(data, 'branco'), { products: 0, openOrders: 1 });
});
