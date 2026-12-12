import assert from 'node:assert/strict';
import test from 'node:test';
import { acknowledgeAttention, attentionCounts, attentionItems, orderSupplyShortage, retainSeenAttention, supplyShortages,
  unseenAttention } from '../src/attention.ts';
import { initial, type Data, type Order, type QuoteInputs } from '../src/data.ts';

const day = '2026-12-06';
const inputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 60, materials: [{ grams: 50, purge: 0 }],
  labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0,
  supplies: [{ supplyId: 'ring', name: 'Argola', unitCost: 0.25, basis: 'piece', quantity: 1 }]
};
const order = (id: string, changes: Partial<Order> = {}): Order => ({
  id, name: `Peça ${id}`, units: 6, total: 60, status: 'queued', updatedAt: '2026-12-01T10:00:00.000Z',
  productionPlan: { units: 1, inputs }, ...changes
});

function data(): Data {
  return {
    ...initial(),
    supplies: [{ id: 'ring', name: 'Argola', minimum: 2, purchases: [{ id: 'c', date: '2026-12-01', quantity: 10, total: 5 }] }],
    orders: [
      order('a', { dueDate: '2026-12-05', customer: 'Ana' }),
      order('b', { dueDate: '2026-12-08' }),
      order('c', { status: 'ready' })
    ],
    proposals: [{ id: 'p', name: 'Vaso', customer: 'Bia', units: 1, unitPrice: 30, issuedOn: '2026-12-01',
      validUntil: '2026-12-07', dueDate: '2026-12-10' }],
    sales: [{ id: 's', name: 'Peça x', units: 1, revenue: 10, cost: 2, fees: 0, date: day, orderId: 'x', estimated: true }]
  };
}

test('reserva os insumos pela ordem dos prazos e aponta quem fica sem estoque', () => {
  const current = data();
  const shortages = supplyShortages(current);
  assert.equal(shortages.has('a'), false);
  assert.deepEqual(shortages.get('b'), [{ supplyId: 'ring', name: 'Argola', missing: 2, unit: 'un.' }]);
  assert.deepEqual(orderSupplyShortage(order('d', { units: 12 }), current), [{ supplyId: 'ring', name: 'Argola', missing: 2, unit: 'un.' }]);
});

test('lista as pendências por urgência e conta as que aparecem no menu', () => {
  const items = attentionItems(data(), day);
  assert.deepEqual(items.map(item => item.id), [
    'late-a', 'supply-b', 'ready-c', 'proposal-p', 'estimated-sales', 'backup'
  ]);
  assert.deepEqual(items[0].target, { type: 'order', id: 'a' });
  assert.match(items[0].detail, /05\/12\/2026 · Ana/);
  assert.deepEqual(attentionCounts(items), { orders: 2, supplies: 1, proposals: 1 });
});

test('aponta o estoque baixo depois que a produção consome os insumos', () => {
  const current = data();
  current.supplies[0].consumptions = [{ id: 'k', date: day, quantity: 9, orderId: 'a' }];
  current.orders = [order('a', { status: 'printing' })];
  const items = attentionItems(current, day);
  assert.ok(items.some(item => item.id === 'low-ring'));
  assert.equal(attentionItems({ ...initial() }, day).length, 0);
});

test('limpa os avisos vistos do contador e preserva as pendências', () => {
  const items = attentionItems(data(), day);
  const orders = items.filter(item => item.page === 'orders');
  const seen = acknowledgeAttention(new Set(), orders);
  assert.deepEqual(attentionCounts(unseenAttention(items, seen)), { supplies: 1, proposals: 1 });
  assert.equal(items.filter(item => item.page === 'orders').length, 2);
  assert.deepEqual(attentionCounts(unseenAttention(items, acknowledgeAttention(seen, items))), {});
});

test('aviso de estoque baixo volta ao zerar ou quando fica baixo depois de repor', () => {
  const current = data();
  current.orders = [];
  current.supplies[0].consumptions = [{ id: 'baixa', date: day, quantity: 8 }];
  const low = (snapshot: Data) => attentionItems(snapshot, day).filter(item => item.id === 'low-ring');
  const seen = acknowledgeAttention(new Set(), low(current));
  assert.equal(unseenAttention(low(current), seen).length, 0);
  const withQuantity = (quantity: number) => ({ ...current, supplies: [{ ...current.supplies[0], consumptions: [{ id: 'baixa', date: day, quantity }] }] });
  assert.equal(unseenAttention(low(withQuantity(9)), seen).length, 0);
  assert.equal(unseenAttention(low(withQuantity(10)), seen).length, 1);
  const restocked = retainSeenAttention(low(withQuantity(0)), seen);
  assert.equal(restocked.size, 0);
  assert.equal(unseenAttention(low(current), restocked).length, 1);
});

test('uma entrega vista hoje ganha aviso novo ao passar do prazo', () => {
  const current = { ...data(), orders: [order('a', { dueDate: day })] };
  const before = attentionItems(current, day).filter(item => item.page === 'orders');
  assert.deepEqual(before.map(item => item.id), ['today-a']);
  const seen = acknowledgeAttention(new Set(), before);
  const after = attentionItems(current, '2026-12-07').filter(item => item.page === 'orders');
  assert.deepEqual(unseenAttention(after, seen).map(item => item.id), ['late-a']);
});

test('lembra de baixar o backup quando nunca baixou ou faz 30 dias', () => {
  const backup = (current: Data) => attentionItems(current, day).find(item => item.id === 'backup');
  assert.equal(backup(data())?.title, 'Nenhum backup baixado ainda');
  assert.deepEqual(backup(data())?.target, { type: 'page', page: 'settings' });
  const recent = data();
  recent.settings = { ...recent.settings, backupDownloadedAt: '2026-11-10' };
  assert.equal(backup(recent), undefined);
  const old = data();
  old.settings = { ...old.settings, backupDownloadedAt: '2026-11-06' };
  assert.equal(backup(old)?.title, 'Último backup baixado há 30 dias');
});

test('avisa quando os dados se aproximam do limite de armazenamento', async () => {
  const { STORAGE_LIMIT_BYTES } = await import('../src/data.ts');
  const current = data();
  assert.equal(attentionItems(current, day).some(item => item.id === 'storage'), false);
  const big = { ...current, customers: [{ id: 'x', name: 'Ana', notes: 'a'.repeat(500) }],
    products: Array.from({ length: Math.ceil(STORAGE_LIMIT_BYTES * 0.8 / 700) }, (_, i) => ({ id: `p${i}`, name: 'Peça', channel: 'Venda direta',
      units: 1, cost: 1, price: 2, fees: 0, estimated: false, taxPending: false, date: day, description: 'd'.repeat(500) })) };
  const warning = attentionItems(big, day).find(item => item.id === 'storage');
  assert.equal(warning?.severity, 'medium');
  assert.match(warning!.title, /^Dados em (7[5-9]|8\d)% do limite$/);
});
