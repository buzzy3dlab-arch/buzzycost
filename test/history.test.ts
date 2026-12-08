import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Data, type Supply } from '../src/data.ts';
import { compactHistory, historySize } from '../src/history.ts';
import { orderConsumption, supplyStock } from '../src/supplies.ts';

test('compactar o histórico antigo junta os registros sem mudar o estoque nem o que cada encomenda usou', () => {
  const supply: Supply = { id: 'branco', name: 'PLA Branco', filamentType: 'pla',
    purchases: [{ id: 'c', date: '2024-01-01', quantity: 5000, total: 500 }],
    consumptions: [
      { id: '1', date: '2024-02-01', orderId: 'a', quantity: 100 },
      { id: '2', date: '2024-02-02', orderId: 'a', quantity: -100 },
      { id: '3', date: '2024-02-03', orderId: 'a', quantity: 120 },
      { id: '4', date: '2024-02-03', orderId: 'a', failure: true, quantity: 30 },
      { id: '5', date: '2024-03-01', saleId: 's', quantity: 40 },
      { id: '6', date: '2024-03-02', orderId: 'b', quantity: 60 },
      { id: '7', date: '2024-03-05', orderId: 'b', quantity: 10 },
      { id: '8', date: '2026-11-01', orderId: 'b', quantity: 5 },
      { id: '9', date: '2024-05-01', orderId: 'c', quantity: 15 },
      { id: '10', date: '2026-12-01', orderId: 'c', quantity: 20 }
    ],
    stockCounts: [{ id: 'k', date: '2024-04-01', quantity: 4600, previousQuantity: 4640, purchaseCount: 1, consumptionCount: 8 }] };
  const data: Data = { ...initial(), supplies: [supply] };
  const size = historySize(data, '2026-12-08');
  assert.equal(size.records, 10);
  assert.equal(size.removable, 3);
  const compacted = compactHistory(data, '2026-12-08');
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify(compacted))));
  const after = compacted.supplies[0];
  assert.equal(after.consumptions?.length, 7);
  assert.equal(supplyStock(after).quantity, supplyStock(supply).quantity);
  for (const order of ['a', 'b', 'c']) {
    assert.equal(orderConsumption(after, order), orderConsumption(supply, order));
    assert.equal(orderConsumption(after, order, true), orderConsumption(supply, order, true));
  }
  // Nada a compactar: devolve o mesmo insumo.
  assert.equal(compactHistory(compacted, '2026-12-08').supplies[0], after);
});
