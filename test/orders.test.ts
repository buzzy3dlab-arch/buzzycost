import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackup, parseBackup } from '../src/backup.ts';
import { initial, parseData, type Order } from '../src/data.ts';
import { groupOrders, moveOrder, orderDeadline } from '../src/orders.ts';

const order: Order = {
  id: 'pedido-1', productId: 'peça-1', name: 'Suporte', customer: 'Cliente', units: 2, total: 32.50,
  dueDate: '2026-12-03', status: 'queued', updatedAt: '2026-12-01T09:00:00.000Z'
};

test('lê dados anteriores ao quadro e preserva a encomenda num backup completo', async () => {
  const legacy = Object.fromEntries(Object.entries(initial()).filter(([key]) => key !== 'orders'));
  assert.deepEqual(parseData(legacy).orders, []);
  const data = { ...initial(), orders: [order] };
  const full = await createBackup(data, async () => new Map(), new AbortController().signal);
  assert.deepEqual(parseBackup(JSON.parse(JSON.stringify(full))).data.orders, [order]);
  assert.throws(() => parseData({ ...data, orders: [{ ...order, status: 'qualquer' }] }), /Dados inválidos/);
});

test('destaca o prazo e ordena primeiro as encomendas abertas mais urgentes', () => {
  const today = '2026-12-03';
  assert.equal(orderDeadline(order, today), 'today');
  assert.equal(orderDeadline({ ...order, dueDate: '2026-12-02' }, today), 'late');
  assert.equal(orderDeadline({ ...order, status: 'delivered' }, today), null);
  assert.equal(orderDeadline({ ...order, dueDate: undefined }, today), null);
  const later = { ...order, id: 'pedido-2', dueDate: '2026-12-04' };
  const without = { ...order, id: 'pedido-3', dueDate: undefined };
  assert.deepEqual(groupOrders([without, later, order]).queued.map(({ id }) => id), [order.id, later.id, without.id]);
});

test('muda apenas o status da encomenda escolhida e conserva seu valor combinado', () => {
  const other = { ...order, id: 'pedido-2' };
  const orders = [order, other];
  const updatedAt = '2026-12-03T10:00:00.000Z';
  const moved = moveOrder(orders, order.id, 'ready', updatedAt);
  assert.deepEqual(moved, [{ ...order, status: 'ready', payments: [], updatedAt }, other]);
  assert.strictEqual(moveOrder(moved, order.id, 'ready', updatedAt), moved);
  assert.strictEqual(moveOrder(moved, 'ausente', 'ready', updatedAt), moved);
});
