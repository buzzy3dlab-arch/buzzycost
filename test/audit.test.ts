// Audit: random sequences of real operations must keep stock, ready pieces and sales in step with the orders.
import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Data, type Order, type QuoteInputs } from '../src/data';
import { customerSummaries } from '../src/customers';
import { syncOrders } from '../src/order-sync';
import { deleteOrder, orderStages, withItems, orderItems } from '../src/orders';
import { orderStockNeeds, failureNeeds, saleSupplyNeeds, productNeeds, supplyStock, readyStocks, NO_FILAMENT } from '../src/supplies';

// Seeded random so failures reproduce.
let seed = Number(process.env.SEED ?? 1);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const base = initial();
const printer = base.printers[0];
const inputs = (grams: number, roll?: string): QuoteInputs => ({ printerId: printer.id, channelId: 'direct', minutes: 100,
  materials: [{ grams, purge: 0, ...(roll ? { supplyId: roll } : {}) }], filament: { type: 'pla', pricePerKg: 100 },
  labor: 3, packaging: 0.5, extras: 1, waste: 10, mode: 'margin', target: 50, discount: 0,
  supplies: [{ supplyId: 'ring', name: 'Argola', unitCost: 0.2, basis: 'piece', quantity: 1 }, { supplyId: 'bag', name: 'Saco', unitCost: 5, basis: 'lot', quantity: 1 }] });
const products = [
  { id: 'p1', name: 'Jesus', channel: 'Venda direta', units: 70, cost: 180, price: 5.5, fees: 0, estimated: false, taxPending: false, date: '2026-12-01', inputs: inputs(700, 'white') },
  { id: 'p2', name: 'Vaso', channel: 'Venda direta', units: 1, cost: 10, price: 30, fees: 0, estimated: false, taxPending: false, date: '2026-12-01', inputs: inputs(80) },
];
const start = (): Data => parseData({ ...base, products, supplies: [
  { id: 'white', name: 'PLA Branco', filamentType: 'pla', rollWeight: 1000, purchases: [{ id: 'a', date: '2026-12-01', quantity: 100000, total: 10000 }] },
  { id: 'black', name: 'PLA Preto', filamentType: 'pla', rollWeight: 1000, purchases: [{ id: 'b', date: '2026-12-01', quantity: 100000, total: 10000 }] },
  { id: 'ring', name: 'Argola', purchases: [{ id: 'c', date: '2026-12-01', quantity: 100000, total: 100 }] },
  { id: 'bag', name: 'Saco', purchases: [{ id: 'd', date: '2026-12-01', quantity: 100000, total: 50 }] }] });

let ids = 0;
const newId = () => `g${++ids}`;
const day = '2026-12-10';

function makeOrder(data: Data, status: Order['status']): Order {
  const kind = pick(['manual', 'p1', 'p2', 'multi']);
  const now = new Date().toISOString();
  const ready = readyStocks(data);
  const piece = (pid: string) => {
    const product = products.find(p => p.id === pid)!;
    const units = int(1, rnd() < 0.5 ? 8 : 80);
    const free = ready.get(pid) ?? 0;
    const readyUnits = rnd() < 0.5 ? Math.min(free, rnd() < 0.5 ? units : int(0, units)) : 0;
    return { id: newId(), productId: pid, name: product.name, units, total: Math.round(product.price * units * 100) / 100,
      productionPlan: { units: product.units, inputs: product.inputs }, ...(readyUnits ? { readyUnits } : {}) };
  };
  const order: Order = { id: newId(), name: 'x', units: 1, total: 10, status, updatedAt: now, payments: [],
    ...(rnd() < 0.3 ? { filamentId: pick(['white', 'black', NO_FILAMENT]) } : {}) };
  if (kind === 'manual') return { ...order, name: 'Manual', units: int(1, 9), total: 50 };
  if (kind === 'multi') return withItems(order, [piece('p1'), piece('p2')]);
  return withItems(order, [piece(kind)]);
}

function check(data: Data, step: string) {
  const delivered = new Set(data.orders.filter(o => o.status === 'delivered').map(o => o.id));
  for (const order of data.orders) {
    const consuming = ['printing', 'ready', 'delivered'].includes(order.status);
    const needs = consuming ? orderStockNeeds(order, data.supplies) : new Map();
    const lost = failureNeeds(order);
    for (const supply of data.supplies) {
      const taken = (supply.consumptions ?? []).filter(r => r.orderId === order.id && !r.failure).reduce((t, r) => t + r.quantity, 0);
      const failed = (supply.consumptions ?? []).filter(r => r.orderId === order.id && r.failure).reduce((t, r) => t + r.quantity, 0);
      assert.equal(taken, needs.get(supply.id) ?? 0, `${step}: pedido ${order.id} (${order.status}) insumo ${supply.id} baixa ${taken} ≠ ${needs.get(supply.id) ?? 0}`);
      assert.equal(failed, lost.get(supply.id) ?? 0, `${step}: falha ${order.id} ${supply.id}`);
    }
    const sales = data.sales.filter(s => s.orderId === order.id);
    assert.equal(sales.length, delivered.has(order.id) ? 1 : 0, `${step}: venda do pedido ${order.id}`);
    if (sales[0]) {
      assert.equal(sales[0].revenue, order.total, `${step}: receita da venda`);
      assert.equal(sales[0].units, order.units, `${step}: unidades da venda`);
    }
  }
  const orderIds = new Set(data.orders.map(o => o.id));
  for (const supply of data.supplies) for (const r of supply.consumptions ?? []) {
    if (r.orderId && !orderIds.has(r.orderId)) {
      const net = (supply.consumptions ?? []).filter(x => x.orderId === r.orderId && !x.failure).reduce((t, x) => t + x.quantity, 0);
      assert.equal(net, 0, `${step}: pedido excluído ${r.orderId} ainda tira ${net} de ${supply.id}`);
    }
  }
  for (const sale of data.sales) if (sale.orderId) assert.ok(orderIds.has(sale.orderId), `${step}: venda órfã`);
  for (const sale of data.sales.filter(s => !s.orderId)) {
    const expected = saleSupplyNeeds(sale, data.products, data.supplies);
    for (const supply of data.supplies) {
      const taken = (supply.consumptions ?? []).filter(r => r.saleId === sale.id).reduce((t, r) => t + r.quantity, 0);
      assert.equal(taken, expected.get(supply.id) ?? 0, `${step}: venda manual ${sale.id} ${supply.id}`);
    }
  }
  for (const run of data.stockRuns ?? []) {
    const expected = productNeeds(run.productId, run.units, data.products, data.supplies, run.filamentId);
    for (const supply of data.supplies) {
      const taken = (supply.consumptions ?? []).filter(r => r.runId === run.id).reduce((t, r) => t + r.quantity, 0);
      assert.equal(taken, expected.get(supply.id) ?? 0, `${step}: produção ${run.id} ${supply.id}`);
    }
  }
  for (const [pid, n] of readyStocks(data)) assert.ok(n >= 0, `${step}: prontas negativas ${pid} ${n}`);
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify(data))), step);
}

test('sequências aleatórias mantêm estoque e vendas coerentes', () => {
  for (let run = 0; run < Number(process.env.RUNS ?? 150); run++) {
    let data = start();
    const log: string[] = [];
    for (let step = 0; step < 25; step++) {
      const op = pick(['create', 'create', 'move', 'move', 'move', 'units', 'roll', 'fail', 'unfail', 'pay', 'delete', 'sale', 'unsale', 'run', 'unrun']);
      let next: Data = data;
      const order = data.orders.length ? pick(data.orders) : undefined;
      const now = new Date().toISOString();
      const edit = (change: (o: Order) => Order) => order ? { ...data, orders: data.orders.map(o => o.id === order.id ? change(o) : o) } : data;
      if (op === 'create') next = { ...data, orders: [...data.orders, makeOrder(data, pick(orderStages))] };
      else if (op === 'move') next = edit(o => ({ ...o, status: pick(orderStages), payments: o.payments ?? [], updatedAt: now }));
      else if (op === 'units') next = edit(o => {
        const items = orderItems(o).map(item => {
          const units = int(1, 90);
          return { ...item, units, readyUnits: item.readyUnits ? Math.min(item.readyUnits, units) : undefined, total: units * 2 };
        });
        return withItems({ ...o, updatedAt: now }, items);
      });
      else if (op === 'roll') next = edit(o => ({ ...o, filamentId: pick(['white', 'black', NO_FILAMENT, undefined]), updatedAt: now }));
      else if (op === 'fail') next = edit(o => ({ ...o, failures: [...(o.failures ?? []), { id: newId(), date: day, rolls: [{ supplyId: pick(['white', 'black']), grams: int(1, 50) }], cost: 1 }] }));
      else if (op === 'unfail') next = edit(o => ({ ...o, failures: (o.failures ?? []).slice(1) }));
      else if (op === 'pay') next = edit(o => ({ ...o, payments: [...(o.payments ?? []), { id: newId(), date: day, amount: 1, method: 'pix' as const }] }));
      else if (op === 'delete' && order) next = deleteOrder(data, order.id);
      else if (op === 'sale') { const p = pick(products); const units = int(1, 30); const free = readyStocks(data).get(p.id) ?? 0;
        next = { ...data, sales: [...data.sales, { id: newId(), name: p.name, units, revenue: units * p.price, cost: 1, fees: 0, date: day, productId: p.id,
          ...(free > 0 && rnd() < 0.5 ? { readyUnits: Math.min(free, units) } : {}) }] }; }
      else if (op === 'unsale') { const manual = data.sales.filter(s => !s.orderId); if (manual.length) { const s = pick(manual); next = { ...data, sales: data.sales.filter(x => x.id !== s.id) }; } }
      else if (op === 'run') { const p = pick(products); next = { ...data, stockRuns: [...(data.stockRuns ?? []), { id: newId(), productId: p.id, name: p.name, units: int(1, 70), date: day }] }; }
      else if (op === 'unrun' && data.stockRuns?.length) { const r = pick(data.stockRuns); if (r.units <= (readyStocks(data).get(r.productId) ?? 0)) next = { ...data, stockRuns: data.stockRuns.filter(x => x.id !== r.id) }; }
      log.push(op + (order ? ` ${order.id}:${order.status}` : ''));
      data = syncOrders(data, next, day, newId).data;
      check(data, `run ${run} passo ${step} (${log.slice(-4).join(' → ')})`);
    }
  }
});

test('encomenda pronta só com peças do estoque passa a baixar ao aumentar a quantidade', () => {
  let data = start();
  data = syncOrders(data, { ...data, stockRuns: [{ id: 'r', productId: 'p2', name: 'Vaso', units: 5, date: day }] }, day, newId).data;
  const order = withItems({ id: 'o', name: 'x', units: 1, total: 1, status: 'ready', updatedAt: new Date().toISOString(), payments: [] } as Order,
    [{ id: 'i', productId: 'p2', name: 'Vaso', units: 5, total: 150, readyUnits: 5, productionPlan: { units: 1, inputs: products[1].inputs } }]);
  data = syncOrders(data, { ...data, orders: [order] }, day, newId).data;
  check(data, 'criada');
  const bigger = withItems(data.orders[0], [{ ...orderItems(data.orders[0])[0], units: 8, total: 240 }]);
  data = syncOrders(data, { ...data, orders: [bigger] }, day, newId).data;
  check(data, 'aumentada');
});

test('arquivar o rolo usado não mexe na baixa quando a encomenda recebe pagamento', () => {
  let data = start();
  data = { ...data, supplies: data.supplies.filter(s => s.id !== 'black') };
  const order = withItems({ id: 'o', name: 'x', units: 1, total: 1, status: 'delivered', updatedAt: new Date().toISOString(), payments: [] } as Order,
    [{ id: 'i', productId: 'p2', name: 'Vaso', units: 2, total: 60, productionPlan: { units: 1, inputs: products[1].inputs } }]);
  data = syncOrders(data, { ...data, orders: [order] }, day, newId).data;
  const before = data.supplies.map(s => [s.id, supplyStock(s).quantity]);
  const archived = { ...data, supplies: [...data.supplies.map(s => s.id === 'white' ? { ...s, archived: true } : s),
    { id: 'black', name: 'PLA Preto', filamentType: 'pla', rollWeight: 1000, purchases: [{ id: 'b', date: '2026-12-01', quantity: 1000, total: 100 }] }] } as Data;
  data = syncOrders(data, archived, day, newId).data;
  const paid = { ...data, orders: data.orders.map(o => ({ ...o, payments: [{ id: 'p', date: day, amount: 60, method: 'pix' as const }] })) };
  data = syncOrders(data, paid, day, newId).data;
  assert.deepEqual(data.supplies.filter(s => s.id !== 'black').map(s => [s.id, supplyStock(s).quantity]), before);
  assert.equal(supplyStock(data.supplies.find(s => s.id === 'black')!).quantity, 1000);
});

test('cliente com pagamento a mais numa encomenda continua devendo a outra', () => {
  const data = start();
  const at = new Date().toISOString();
  const orders: Order[] = [
    { id: 'a', name: 'A', customer: 'Ana', units: 1, total: 50, status: 'delivered', updatedAt: at, payments: [{ id: 'p1', date: day, amount: 60, method: 'pix' }] },
    { id: 'b', name: 'B', customer: 'Ana', units: 1, total: 40, status: 'queued', updatedAt: at, payments: [] }
  ];
  const [summary] = customerSummaries({ ...data, orders, customers: [{ id: 'c', name: 'Ana' }] }, day);
  assert.equal(summary.receivable, 40);
});

test('ficha do cliente junta nomes com acento e espaço diferentes e usa a data do Brasil', () => {
  const data = start();
  const orders: Order[] = [
    // 23:30 em São Paulo do dia 10 ainda é dia 10, embora em UTC já seja dia 11.
    { id: 'a', name: 'A', customer: 'José  Silva', units: 1, total: 50, status: 'queued', updatedAt: '2026-12-11T02:30:00.000Z', payments: [] },
    { id: 'b', name: 'B', customer: 'jose silva', units: 1, total: 40, status: 'queued', updatedAt: '2026-12-01T12:00:00.000Z', payments: [] },
    { id: 'c', name: 'C', customer: 'Outra', units: 1, total: 10, status: 'queued', updatedAt: '2026-12-01T12:00:00.000Z', payments: [] }
  ];
  const [summary, other] = customerSummaries({ ...data, orders, customers: [{ id: 'c', name: 'José Silva' }, { id: 'd', name: 'Sem pedidos' }] }, day);
  assert.equal(summary.orders, 2);
  assert.equal(summary.total, 90);
  assert.equal(summary.lastActivity, '2026-12-10');
  assert.equal(other.orders, 0);
  assert.equal(other.lastActivity, undefined);
});
