import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, parseData, stockBalances, type Movement, type Sale } from '../src/data.ts';
import { monthlySales, summarizeSales } from '../src/finance.ts';

test('carrega um backup anterior sem estoque e conserva os registros existentes', () => {
  const { stock: _unused, ...legacy } = initial();
  const products = [{
    id: 'piece', name: 'Suporte', channel: 'Direta', units: 4, cost: 25, price: 15,
    fees: 4, estimated: true, date: '2026-11-29'
  }];
  const data = parseData({ ...legacy, products });
  assert.deepEqual(data.stock, []);
  assert.deepEqual(data.products, [{ ...products[0], taxPending: true }]);
  assert.deepEqual(data.printers, legacy.printers);
});

test('usa a precisão de centésimos de grama e impede origem de saldo negativo', () => {
  const base = { filamentId: 'pla', filamentName: 'PLA', date: '2026-11-15', note: 'Registro de teste' };
  const movements: Movement[] = [
    { ...base, id: 'one', grams: 0.30, direction: 'in' },
    { ...base, id: 'two', grams: 0.1, direction: 'out' },
    { ...base, id: 'three', grams: 0.2, direction: 'out' }
  ];
  assert.equal(stockBalances(movements).get('pla'), 0);
  assert.throws(() => stockBalances([...movements, { ...base, id: 'four', grams: 0.01, direction: 'out' }]), /saldo/);
  assert.throws(() => stockBalances([{ ...movements[0], date: '2026-11-16' }, movements[1]]), /saldo/);
});

test('agrupa receitas e lucros com as respectivas taxas em ordem cronológica', () => {
  const sale: Sale = { id: '1', name: 'Suporte', date: '2026-11-28', units: 4, revenue: 60, cost: 25, fees: 5 };
  const sales = [sale, { ...sale, id: '2', date: '2026-10-01', revenue: 20 }];
  assert.deepEqual(summarizeSales(sales), { revenue: 80, cost: 50, fees: 10, profit: 20, margin: 25 });
  assert.deepEqual(monthlySales(sales).map(x => [x.month, x.revenue, x.profit]), [['10/2026', 20, -10], ['11/2026', 60, 30]]);
});
