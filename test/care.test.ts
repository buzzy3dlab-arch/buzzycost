import assert from 'node:assert/strict';
import test from 'node:test';
import { attentionItems } from '../src/attention.ts';
import { initial, parseData, type Data, type Order, type QuoteInputs } from '../src/data.ts';
import { dueMaintenance, maintenanceStatus, printedHours } from '../src/maintenance.ts';
import { weekAgenda } from '../src/orders.ts';

const day = '2026-12-07';
const inputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 50, purge: 0 }],
  labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
};
const order = (id: string, changes: Partial<Order>): Order => ({
  id, name: `Peça ${id}`, units: 2, total: 50, status: 'queued', updatedAt: '2026-12-01T10:00:00.000Z',
  productionPlan: { units: 1, inputs }, ...changes
});

test('conta as horas impressas e avisa quando a manutenção vence', () => {
  const data: Data = { ...initial(),
    printers: [{ ...initial().printers[0], hourOffset: 100,
      maintenance: [{ id: 'bico', name: 'Trocar o bico', everyHours: 105, doneAtHours: 0 },
        { id: 'mesa', name: 'Nivelar a mesa', everyHours: 50, doneAtHours: 100 }] }],
    orders: [order('a', { status: 'delivered' }), order('b', { status: 'printing' }), order('c', { status: 'queued' })],
    products: [{ id: 'p', name: 'Vaso', channel: 'Venda direta', units: 2, cost: 1, price: 2, fees: 0, estimated: false,
      taxPending: false, date: day, inputs: { ...inputs, minutes: 60 } }],
    sales: [{ id: 's', name: 'Vaso', units: 4, revenue: 8, cost: 2, fees: 0, date: day, productId: 'p' }]
  };
  assert.equal(printedHours(data, data.printers[0]), 110);
  assert.deepEqual(maintenanceStatus(data.printers[0].maintenance![1], 110), { since: 10, due: false, soon: false, left: 40 });
  assert.deepEqual(dueMaintenance(data).map(entry => entry.task.id), ['bico']);
  assert.ok(attentionItems(data, day).some(item => item.id === 'care-creality-hi-bico' && item.page === 'printers'));
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify(data))));
});

test('agenda da semana separa atrasadas e entregas dos próximos 7 dias', () => {
  const agenda = weekAgenda([
    order('late', { dueDate: '2026-12-05' }), order('today', { dueDate: day }), order('fri', { dueDate: '2026-12-11' }),
    order('next', { dueDate: '2026-12-20' }), order('done', { dueDate: day, status: 'delivered' }), order('none', {})
  ], day);
  assert.deepEqual(agenda.late.map(item => item.id), ['late']);
  assert.equal(agenda.days.length, 7);
  assert.deepEqual(agenda.days.map(entry => entry.label), ['Hoje', 'Amanhã', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']);
  assert.deepEqual(agenda.days[0].orders.map(item => item.id), ['today']);
  assert.deepEqual(agenda.days[4].orders.map(item => item.id), ['fri']);
  assert.equal(agenda.later, 1);
});
