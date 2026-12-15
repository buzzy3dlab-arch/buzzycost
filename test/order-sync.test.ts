import assert from 'node:assert/strict';
import test from 'node:test';
import { laborCost, makePricingInput, withTax } from '../src/catalog.ts';
import { addCustomerNames, customerSummaries, instagramUsername, updateCustomer, whatsappLink, whatsappNumber } from '../src/customers.ts';
import { initial, parseData, type Data, type Order, type OrderProfitReview, type Proposal, type QuoteInputs } from '../src/data.ts';
import { hourlyRanking, openOrders, topSellers } from '../src/finance.ts';
import { syncOrders } from '../src/order-sync.ts';
import { deleteOrder } from '../src/orders.ts';
import { printQueue } from '../src/print-queue.ts';
import { nextProposalNumber, proposalFollowUp, proposalNumber } from '../src/proposals.ts';
import { orderStockNeeds, supplyRunningLow, supplyShoppingList, supplyStock } from '../src/supplies.ts';

const day = '2026-12-05';
const inputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 100, purge: 0 }],
  filament: { type: 'pla', pricePerKg: 130 }, labor: 0, packaging: 1, extras: 0, waste: 0,
  mode: 'margin', target: 55, discount: 0,
  supplies: [
    { supplyId: 'ring', name: 'Argola', unitCost: 0.25, basis: 'piece', quantity: 2 },
    { supplyId: 'bag', name: 'Sacola', unitCost: 0.8, basis: 'lot', quantity: 1 }
  ]
};
const order: Order = {
  id: 'pedido', name: 'Chaveiro', customer: 'Ana Souza', units: 4, total: 80, status: 'queued',
  updatedAt: '2026-12-01T10:00:00.000Z', dueDate: '2026-12-10', productionPlan: { units: 2, inputs }
};

function base(): Data {
  return {
    ...initial(),
    supplies: [
      { id: 'ring', name: 'Argola', purchases: [{ id: 'c1', date: '2026-12-01', quantity: 100, total: 25 }] },
      { id: 'bag', name: 'Sacola', purchases: [{ id: 'c2', date: '2026-12-01', quantity: 10, total: 8 }], minimum: 9 }
    ],
    orders: [order]
  };
}

let sequence = 0;
const newId = () => `id-${++sequence}`;
const move = (data: Data, status: Order['status'], changes: Partial<Order> = {}) => syncOrders(data, {
  ...data, orders: data.orders.map(item => item.id === order.id ? { ...item, ...changes, status } : item)
}, day, newId);

test('dá baixa nos insumos ao entrar em produção e devolve ao voltar para A produzir', () => {
  const start = base();
  const printing = move(start, 'printing');
  assert.deepEqual(printing.notes, ['Estoque de insumos atualizado.']);
  assert.equal(supplyStock(printing.data.supplies[0]).quantity, 100 - 8);
  // Two lots of the quote make four pieces: two bags.
  assert.equal(supplyStock(printing.data.supplies[1]).quantity, 8);
  assert.equal(supplyRunningLow(printing.data.supplies[1]), true);
  assert.deepEqual(supplyShoppingList(printing.data.supplies).map(item => [item.supply.id, item.missing]), [['bag', 10]]);

  // Moving on to Pronta does not consume again.
  const ready = move(printing.data, 'ready');
  assert.equal(supplyStock(ready.data.supplies[0]).quantity, 92);
  const back = move(ready.data, 'queued');
  assert.equal(supplyStock(back.data.supplies[0]).quantity, 100);
  assert.equal(back.data.supplies[0].consumptions?.length, 2);
  assert.doesNotThrow(() => parseData(back.data));
});

test('uma contagem física cobre as baixas anteriores', () => {
  const printing = move(base(), 'printing').data;
  const ring = printing.supplies[0];
  const counted = { ...ring, stockCounts: [{ id: 'k', date: day, quantity: 90, previousQuantity: 92, purchaseCount: 1,
    consumptionCount: ring.consumptions!.length }] };
  assert.equal(supplyStock(counted).quantity, 90);
  const returned = move({ ...printing, supplies: [counted, printing.supplies[1]] }, 'queued').data;
  assert.equal(supplyStock(returned.supplies[0]).quantity, 98);
});

test('usa o consumo real da conferência de lucro para a baixa', () => {
  const review: OrderProfitReview = {
    units: 4, printer: initial().printers[0], energy: 1, rate: { name: 'Venda direta', fee: 0, fixed: 0, confirmed: true },
    inputs: { ...inputs, supplies: [{ ...inputs.supplies![1], quantity: 3 }] }
  };
  const needs = orderStockNeeds({ ...order, profitReview: review }, []);
  assert.deepEqual([...needs], [['bag', 3]]);
  assert.deepEqual([...orderStockNeeds(order, [])], [['ring', 8], ['bag', 2]]);
});

test('registra a venda ao entregar, atualiza ao editar e remove ao desfazer a entrega', () => {
  const delivered = move(base(), 'delivered');
  assert.ok(delivered.notes.includes('Venda registrada em Vendas.'));
  const [sale] = delivered.data.sales;
  assert.equal(sale.orderId, order.id);
  assert.equal(sale.revenue, 80);
  assert.equal(sale.units, 4);
  assert.equal(sale.date, day);
  assert.equal(sale.estimated, true);
  assert.ok(sale.cost > 0);
  assert.doesNotThrow(() => parseData(delivered.data));

  const edited = move(delivered.data, 'delivered', { total: 90 });
  assert.equal(edited.data.sales.length, 1);
  assert.equal(edited.data.sales[0].id, sale.id);
  assert.equal(edited.data.sales[0].revenue, 90);

  const review: OrderProfitReview = {
    units: 4, printer: initial().printers[0], energy: 1, rate: { name: 'Venda direta', fee: 5, fixed: 0, confirmed: true },
    inputs: { ...inputs, materials: [{ grams: 200, purge: 0 }], minutes: 240 }
  };
  const reviewed = move(edited.data, 'delivered', { profitReview: review });
  assert.equal(reviewed.data.sales[0].estimated, undefined);
  assert.equal(reviewed.data.sales[0].fees, 4.5);

  const undone = move(reviewed.data, 'ready');
  assert.deepEqual(undone.data.sales, []);
  assert.ok(undone.notes.includes('A venda da encomenda saiu de Vendas.'));
});

test('não altera encomendas antigas que não mudaram', () => {
  const legacy = { ...base(), orders: [{ ...order, status: 'delivered' as const }] };
  const result = syncOrders(legacy, { ...legacy, settings: { ...legacy.settings, energy: 2 } }, day, newId);
  assert.deepEqual(result.data.sales, []);
  assert.equal(result.data.supplies[0].consumptions, undefined);
  assert.deepEqual(result.notes, []);
});

test('cadastra clientes novos e propaga a troca de nome', () => {
  const start = base();
  const created = syncOrders({ ...start, orders: [] }, start, day, newId);
  assert.deepEqual(created.data.customers.map(customer => customer.name), ['Ana Souza']);
  assert.equal(addCustomerNames(created.data.customers, ['  ana   souza '], newId), created.data.customers);

  const proposal: Proposal = { id: 'p', name: 'Chaveiro', customer: 'ANA SOUZA', units: 4, unitPrice: 20,
    issuedOn: day, validUntil: '2026-12-06', dueDate: '2026-12-10' };
  const withProposal = { ...created.data, proposals: [proposal] };
  const renamed = updateCustomer(withProposal, { ...created.data.customers[0], name: 'Ana S. Lima', phone: '(11) 91234-5678' });
  assert.equal(renamed.orders[0].customer, 'Ana S. Lima');
  assert.equal(renamed.proposals[0].customer, 'Ana S. Lima');
  const [summary] = customerSummaries(renamed, day);
  assert.equal(summary.orders, 1);
  assert.equal(summary.pendingProposals, 1);
  assert.doesNotThrow(() => parseData(renamed));
});

test('monta o link do WhatsApp com o código do Brasil', () => {
  assert.equal(whatsappNumber('(11) 91234-5678'), '5511912345678');
  assert.equal(whatsappNumber('+55 11 91234-5678'), '5511912345678');
  assert.equal(whatsappNumber(), '');
  assert.equal(whatsappLink('Olá, tudo bem?', '11 3456-7890'), 'https://wa.me/551134567890?text=Ol%C3%A1%2C%20tudo%20bem%3F');
});

test('normaliza o Instagram, preserva o perfil no backup e aceita clientes antigos', () => {
  for (const input of ['buzzy.3d', ' @Buzzy.3D ', 'instagram.com/Buzzy.3D', 'https://www.instagram.com/buzzy.3d/?igsh=abc']) {
    assert.equal(instagramUsername(input), 'buzzy.3d');
  }
  for (const input of ['', 'javascript:alert(1)', 'https://instagram.com.exemplo.net/buzzy', 'https://instagram.com/p/123/', 'buzzy..3d']) {
    assert.equal(instagramUsername(input), undefined);
  }

  const existing = { id: 'c1', name: 'Ana', email: 'ana@example.test' };
  const before = parseData({ ...initial(), customers: [existing] });
  assert.equal(before.customers[0].instagram, undefined);
  const updated = updateCustomer(before, { ...existing, instagram: instagramUsername('@Buzzy.3D') });
  assert.deepEqual(parseData(JSON.parse(JSON.stringify(updated))).customers, [{ ...existing, instagram: 'buzzy.3d' }]);
  assert.throws(() => parseData({ ...initial(), customers: [{ ...existing, instagram: 'https://outro.example' }] }));
});

test('numera os orçamentos em sequência e mantém o número dos antigos', () => {
  const legacy: Proposal = { id: 'abcdef12-3456', name: 'Peça', customer: 'Ana', units: 1, unitPrice: 10,
    issuedOn: '2026-12-01', validUntil: '2026-12-06', dueDate: '2026-12-10' };
  assert.equal(proposalNumber(legacy), 'BZ-ABCDEF12');
  assert.equal(nextProposalNumber([legacy]), 1);
  const numbered = { ...legacy, id: 'outro', number: 7 };
  assert.equal(proposalNumber(numbered), 'BZ-2026-0007');
  assert.equal(nextProposalNumber([legacy, numbered]), 8);
  assert.equal(proposalFollowUp(legacy, day), 'expiring');
  assert.equal(proposalFollowUp(legacy, '2026-12-07'), 'expired');
  assert.equal(proposalFollowUp(legacy, '2026-12-01'), null);
  assert.equal(proposalFollowUp({ ...legacy, orderId: 'x' }, '2026-12-07'), null);
});

test('prevê a conclusão das encomendas pela capacidade diária das impressoras', () => {
  const data: Data = { ...base(), settings: { ...initial().settings, printHoursPerDay: 2 }, orders: [
    { ...order, id: 'a', dueDate: '2026-12-05' },
    { ...order, id: 'b', dueDate: '2026-12-06' },
    { ...order, id: 'c', productionPlan: undefined, dueDate: undefined }
  ] };
  const queue = printQueue(data, day);
  // Each order takes 4 h; with 2 h a day the first ends on the 6th and the second on the 8th.
  assert.deepEqual(queue.entries.get('a'), { minutes: 240, finishOn: '2026-12-06', late: true, missing: [] });
  assert.deepEqual(queue.entries.get('b'), { minutes: 240, finishOn: '2026-12-08', late: true, missing: [] });
  assert.equal(queue.entries.get('c')?.minutes, null);
  assert.equal(queue.unknown, 1);
  assert.equal(queue.late, 2);
  assert.equal(queue.finishOn, '2026-12-08');
});

test('soma o imposto às taxas e calcula a mão de obra pelo tempo', () => {
  const rate = { name: 'Venda direta', fee: 2, fixed: 1, confirmed: true };
  assert.equal(withTax(rate, 0), rate);
  assert.deepEqual(withTax(rate, 6), { ...rate, fee: 8, taxRate: 6 });
  assert.equal(laborCost(30, 25), 12.5);
  assert.equal(laborCost(), 0);
  const pricing = makePricingInput({ ...inputs, labor: 2, laborMinutes: 90, laborRate: 20 }, 2, initial().printers[0], 1, rate);
  assert.equal(pricing.labor, 32);
});

test('resume as peças mais lucrativas, o lucro por hora e as encomendas em aberto', () => {
  const sales = [
    { id: '1', name: 'Vaso', units: 1, revenue: 50, cost: 20, fees: 5, date: day },
    { id: '2', name: 'vaso ', units: 2, revenue: 100, cost: 40, fees: 10, date: day },
    { id: '3', name: 'Chaveiro', units: 10, revenue: 60, cost: 10, fees: 0, date: day }
  ];
  assert.deepEqual(topSellers(sales).map(item => [item.name, item.profit, item.units]), [['Vaso', 75, 3], ['Chaveiro', 50, 10]]);
  const product = { id: 'v', name: 'Vaso', channel: 'Venda direta', units: 1, cost: 10, price: 30, fees: 0, estimated: false,
    taxPending: false, date: day, inputs: { ...inputs, minutes: 120 } };
  assert.deepEqual(hourlyRanking([product, { ...product, id: 'x', inputs: undefined }]).map(item => item.perHour), [10]);
  assert.deepEqual(openOrders([order, { ...order, id: 'd', status: 'delivered' }]),
    { count: 1, total: 80, receivable: 80, deposits: 0, unpaidDelivered: 0 });
});

test('a venda manual de uma peça do catálogo dá baixa nos insumos e devolve ao ser excluída', () => {
  const product = { id: 'chaveiro', name: 'Chaveiro', channel: 'Venda direta', units: 2, cost: 10, price: 20, fees: 0,
    estimated: false, taxPending: false, date: day, inputs };
  const start = { ...base(), orders: [], products: [product] };
  const sale = { id: 'v1', name: 'Chaveiro', units: 3, revenue: 60, cost: 15, fees: 0, date: day, productId: 'chaveiro' };
  const sold = syncOrders(start, { ...start, sales: [sale] }, day, newId);
  // 2 rings per piece and 1 bag per lot of 2 pieces: 3 pieces take 6 rings and 2 bags.
  assert.equal(supplyStock(sold.data.supplies[0]).quantity, 94);
  assert.equal(supplyStock(sold.data.supplies[1]).quantity, 8);
  assert.equal(sold.data.supplies[0].consumptions?.[0].saleId, 'v1');
  assert.ok(sold.notes.includes('Estoque de insumos atualizado.'));
  assert.doesNotThrow(() => parseData(sold.data));

  // Saving something else does not deduct again.
  const again = syncOrders(sold.data, { ...sold.data, settings: { ...sold.data.settings, energy: 2 } }, day, newId);
  assert.equal(supplyStock(again.data.supplies[0]).quantity, 94);

  const removed = syncOrders(sold.data, { ...sold.data, sales: [] }, day, newId);
  assert.equal(supplyStock(removed.data.supplies[0]).quantity, 100);
  assert.equal(supplyStock(removed.data.supplies[1]).quantity, 10);

  const skipped = syncOrders(start, { ...start, sales: [{ ...sale, skipSupplies: true }] }, day, newId);
  assert.equal(skipped.data.supplies[0].consumptions, undefined);
});

test('a venda criada pela encomenda entregue não desconta os insumos outra vez', () => {
  const printing = move(base(), 'printing');
  const delivered = move(printing.data, 'delivered');
  assert.equal(delivered.data.sales.length, 1);
  assert.equal(supplyStock(delivered.data.supplies[0]).quantity, 92);
  const removed = syncOrders(delivered.data, { ...delivered.data, sales: [] }, day, newId);
  assert.equal(supplyStock(removed.data.supplies[0]).quantity, 92);
});

test('excluir encomenda devolve o estoque, tira a venda e solta o orçamento', () => {
  const printing = move(base(), 'printing');
  assert.equal(supplyStock(printing.data.supplies[0]).quantity, 92);
  const quote: Proposal = { id: 'q', name: 'Chaveiro', customer: 'Ana Souza', units: 4, unitPrice: 20, orderId: order.id,
    issuedOn: '2026-12-01', validUntil: '2026-12-06', dueDate: '2026-12-10' };
  const withQuote = { ...printing.data, proposals: [quote] };
  const removed = deleteOrder(withQuote, order.id);
  assert.deepEqual(removed.orders, []);
  assert.equal(removed.proposals[0].orderId, undefined, 'o orçamento volta a aguardar');
  const synced = syncOrders(withQuote, removed, day, newId);
  assert.equal(supplyStock(synced.data.supplies[0]).quantity, 100);
  assert.equal(supplyStock(synced.data.supplies[1]).quantity, 10);
  assert.ok(synced.notes.includes('O filamento e os insumos voltaram ao estoque.'));
  assert.doesNotThrow(() => parseData(synced.data));

  const delivered = move(printing.data, 'delivered');
  assert.equal(delivered.data.sales.length, 1);
  const gone = syncOrders(delivered.data, deleteOrder(delivered.data, order.id), day, newId);
  assert.deepEqual(gone.data.sales, []);
  assert.equal(supplyStock(gone.data.supplies[0]).quantity, 100);

  // Filament lost in a failed print was really used: it stays out of stock.
  const failed = syncOrders(printing.data, { ...printing.data, orders: printing.data.orders.map(item =>
    ({ ...item, failures: [{ id: 'f', date: day, rolls: [{ supplyId: 'ring', grams: 5 }], cost: 1 }] })) }, day, newId);
  assert.equal(supplyStock(failed.data.supplies[0]).quantity, 87);
  const dropped = syncOrders(failed.data, deleteOrder(failed.data, order.id), day, newId);
  assert.equal(supplyStock(dropped.data.supplies[0]).quantity, 95);
});

test('mais vendidos: encomenda com várias peças conta cada peça separada', () => {
  const order = { id: 'o', name: 'Chaveiro + Vaso', units: 12, total: 100, status: 'delivered' as const, updatedAt: '2026-12-01T12:00:00.000Z',
    items: [{ id: 'a', name: 'Chaveiro', units: 10, total: 40 }, { id: 'b', name: 'Vaso', units: 2, total: 60 }] };
  const sales = [
    { id: '1', name: 'Chaveiro + Vaso', units: 12, revenue: 100, cost: 40, fees: 10, date: day, orderId: 'o' },
    { id: '2', name: 'Vaso', units: 1, revenue: 30, cost: 10, fees: 3, date: day }
  ];
  // Custo da cotação: chaveiros 10, vaso 30 → 1/4 e 3/4 do custo da venda; taxas pelo valor de cada peça.
  const cost = (_: unknown, item: { id: string }) => item.id === 'a' ? 10 : 30;
  const best = topSellers(sales, 5, [order], cost).map(item => [item.name, Math.round(item.profit * 100) / 100, item.units, item.revenue]);
  assert.deepEqual(best, [['Vaso', 41, 3, 90], ['Chaveiro', 26, 10, 40]]);
  // Sem custo por peça, o custo se divide pelo valor; a soma do lucro continua a da venda.
  const even = topSellers(sales, 5, [order]);
  assert.equal(Math.round(even.reduce((sum, item) => sum + item.profit, 0) * 100) / 100, 50 + 17);
  // Sem a encomenda, a venda continua um item só.
  assert.deepEqual(topSellers(sales.slice(0, 1)).map(item => item.name), ['Chaveiro + Vaso']);
});
