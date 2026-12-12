import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, parseData, type Sale } from '../src/data.ts';
import { monthlySales, summarizeSales } from '../src/finance.ts';

test('carrega um backup anterior com o estoque antigo de filamento e conserva os registros existentes', () => {
  const products = [{
    id: 'piece', name: 'Suporte', channel: 'Direta', units: 4, cost: 25, price: 15,
    fees: 4, estimated: true, date: '2026-11-29'
  }];
  const stock = [{ id: 'out', filamentId: 'pla', filamentName: 'PLA', date: '2026-11-15', grams: 10, direction: 'out', note: 'Antigo' }];
  const data = parseData({ ...initial(), stock, products });
  assert.equal('stock' in data, false);
  assert.deepEqual(data.products, [{ ...products[0], taxPending: true }]);
  assert.deepEqual(data.printers, initial().printers);
});

test('agrupa receitas e lucros com as respectivas taxas em ordem cronológica', () => {
  const sale: Sale = { id: '1', name: 'Suporte', date: '2026-11-28', units: 4, revenue: 60, cost: 25, fees: 5 };
  const sales = [sale, { ...sale, id: '2', date: '2026-10-01', revenue: 20 }];
  assert.deepEqual(summarizeSales(sales), { revenue: 80, cost: 50, fees: 10, profit: 20, margin: 25 });
  assert.deepEqual(monthlySales(sales).map(x => [x.month, x.revenue, x.profit]), [['10/2026', 20, -10], ['11/2026', 60, 30]]);
});
