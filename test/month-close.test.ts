import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Data } from '../src/data.ts';
import { monthBounds, monthClose, monthExpenses, recentMonths } from '../src/month-close.ts';

test('despesas mensais contam do início até parar; avulsas só no mês', () => {
  const expenses = [
    { id: 'das', name: 'DAS', amount: 75.9, date: '2026-10-20', monthly: true },
    { id: 'net', name: 'Internet', amount: 100, date: '2026-11-05', monthly: true, until: '2026-11-30' },
    { id: 'bico', name: 'Bico', amount: 40, date: '2026-12-03' }
  ];
  assert.deepEqual(monthExpenses(expenses, '2026-12').map(item => item.id), ['das', 'bico']);
  assert.deepEqual(monthExpenses(expenses, '2026-11').map(item => item.id), ['das', 'net']);
  assert.deepEqual(monthExpenses(expenses, '2026-09').map(item => item.id), []);
  assert.deepEqual(monthBounds('2028-02'), { start: '2028-02-01', end: '2028-02-29' });
  assert.deepEqual(recentMonths('2026-01-15', 3), ['2026-01', '2025-12', '2025-11']);
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify({ ...initial(), expenses }))));
});

test('fechamento soma vendas, recebimentos e despesas e mostra o lucro real', () => {
  const data: Data = { ...initial(),
    sales: [
      { id: 's1', name: 'Vaso', units: 1, revenue: 100, cost: 30, fees: 5, date: '2026-12-02', orderId: 'o1' },
      { id: 's2', name: 'Chaveiro', units: 10, revenue: 50, cost: 10, fees: 0, date: '2026-12-04' },
      { id: 's3', name: 'Antiga', units: 1, revenue: 80, cost: 20, fees: 0, date: '2026-11-20' }
    ],
    orders: [
      { id: 'o1', name: 'Vaso', units: 1, total: 100, status: 'delivered', updatedAt: '2026-12-02T10:00:00.000Z',
        payments: [{ id: 'p1', date: '2026-11-28', amount: 50, method: 'pix' }, { id: 'p2', date: '2026-12-02', amount: 30, method: 'cash' }] },
      { id: 'o2', name: 'Troféu', units: 1, total: 200, status: 'queued', updatedAt: '2026-12-03T10:00:00.000Z',
        payments: [{ id: 'p3', date: '2026-12-03', amount: 100, method: 'pix' }] }
    ],
    expenses: [{ id: 'das', name: 'DAS', amount: 75.9, date: '2026-01-20', monthly: true }]
  };
  const close = monthClose(data, '2026-12');
  assert.equal(close.sales, 2);
  assert.equal(close.revenue, 150);
  assert.equal(close.salesProfit, 105);
  assert.equal(close.spent, 75.9);
  assert.equal(close.profit, 29.1);
  assert.equal(close.received, 180);
  assert.equal(close.receivable, 120);
});

test('relatório de filamento do mês separa o que virou peça do que foi perdido em falhas', async () => {
  const { monthFilament } = await import('../src/month-close.ts');
  const branco = { id: 'branco', name: 'PLA Branco', filamentType: 'pla' as const,
    purchases: [{ id: 'c', date: '2026-11-01', quantity: 1000, total: 100 }],
    consumptions: [{ id: 'a', date: '2026-12-02', orderId: 'o', quantity: 300 }, { id: 'b', date: '2026-12-03', orderId: 'o', quantity: -100 },
      { id: 'f', date: '2026-12-04', orderId: 'o', failure: true, quantity: 50 }, { id: 'n', date: '2026-11-30', saleId: 's', quantity: 70 }] };
  const argola = { id: 'argola', name: 'Argola', purchases: [], consumptions: [{ id: 'x', date: '2026-12-02', quantity: 5 }] };
  const report = monthFilament([branco, argola], '2026-12');
  assert.equal(report.rows.length, 1);
  assert.deepEqual({ used: report.used, lost: report.lost, cost: report.cost, lostCost: report.lostCost }, { used: 200, lost: 50, cost: 25, lostCost: 5 });
});

test('fechamento conta vendas com custo estimado ou sem custo como pendentes', async () => {
  const { monthClose, costPending } = await import('../src/month-close.ts');
  const sale = (id: string, cost: number, estimated?: boolean) =>
    ({ id, productId: 'p', name: 'Vaso', units: 1, date: '2026-12-02', revenue: 50, cost, fees: 0, ...(estimated ? { estimated } : {}) });
  const sales = [sale('a', 20), sale('b', 0), sale('c', 15, true), { ...sale('d', 0), revenue: 0 }];
  assert.deepEqual(sales.map(costPending), [false, true, true, false]);
  assert.equal(monthClose({ sales, orders: [], expenses: [] }, '2026-12').pending, 2);
});
