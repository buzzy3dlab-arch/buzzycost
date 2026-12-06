import assert from 'node:assert/strict';
import test from 'node:test';
import { attentionItems } from '../src/attention.ts';
import { initial, parseData, type Data, type Order, type QuoteInputs } from '../src/data.ts';
import { openOrders } from '../src/finance.ts';
import { orderMessages } from '../src/messages.ts';
import {
  addPayment, checklistDone, groupOrders, moveOrder, initialOrderStage, orderPayment, readyToPrint, removePayment, toggleChecklist
} from '../src/orders.ts';
import { printQueue } from '../src/print-queue.ts';
import { approveProposal, proposalDates, proposalMessage, quickProposal } from '../src/proposals.ts';

const day = '2026-12-06';
const at = '2026-12-06T10:00:00.000Z';
const inputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 50, purge: 0 }],
  labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
};
const order = (changes: Partial<Order> = {}): Order => ({
  id: 'o1', name: 'Vaso geométrico', customer: 'Ana Souza', units: 2, total: 100, status: 'file', updatedAt: at,
  productionPlan: { units: 1, inputs }, ...changes
});

test('soma pagamentos em centavos e indica a situação', () => {
  const base = order({ total: 100.1 });
  assert.deepEqual(orderPayment(base), { paid: 0, balance: 100.1, status: 'pending' });
  const deposit = addPayment(base, { id: 'p1', date: day, amount: 50.05, method: 'pix' }, at);
  assert.deepEqual(orderPayment(deposit), { paid: 50.05, balance: 50.05, status: 'partial' });
  const paid = addPayment(deposit, { id: 'p2', date: day, amount: 50.05, method: 'cash' }, at);
  assert.deepEqual(orderPayment(paid), { paid: 100.1, balance: 0, status: 'paid' });
  assert.equal(orderPayment(removePayment(paid, 'p1', at)).status, 'partial');
});

test('encomendas entregues antes dos pagamentos contam como pagas até mudarem de etapa', () => {
  const legacy = order({ status: 'delivered' });
  assert.equal(orderPayment(legacy).status, 'paid');
  const [reopened] = moveOrder([legacy], legacy.id, 'ready', at);
  assert.deepEqual(reopened.payments, []);
  const [delivered] = moveOrder([reopened], legacy.id, 'delivered', at);
  assert.equal(orderPayment(delivered).balance, 100);
  const [moved] = moveOrder([order({ status: 'printing' })], 'o1', 'delivered', at);
  assert.equal(orderPayment(moved).status, 'pending');
});

test('aceita pagamentos e checklist no backup e rejeita valores inválidos', () => {
  const data = { ...initial(), orders: [order({ checklist: { file: true }, payments: [{ id: 'p', date: day, amount: 10, method: 'pix' }] })] };
  assert.equal(parseData(JSON.parse(JSON.stringify(data))).orders[0].payments?.[0].amount, 10);
  const invalid = { ...data, orders: [order({ payments: [{ id: 'p', date: day, amount: -1, method: 'pix' }] })] };
  assert.throws(() => parseData(JSON.parse(JSON.stringify(invalid))));
});

test('peças novas começam em Arquivo e ficam prontas para imprimir quando fatiadas', () => {
  assert.equal(initialOrderStage(), 'file');
  assert.equal(initialOrderStage('peca'), 'queued');
  let current = order();
  assert.equal(readyToPrint(current), false);
  current = toggleChecklist(current, 'file', at);
  current = toggleChecklist(current, 'sliced', at);
  assert.equal(readyToPrint(current), true);
  assert.equal(checklistDone(current), 2);
  assert.equal(checklistDone(toggleChecklist(current, 'sliced', at)), 1);
  assert.equal(groupOrders([current]).file.length, 1);
});

test('orçamento sem peça do catálogo vira encomenda em Arquivo', () => {
  const data = { ...initial(), proposals: [{ id: 'p', name: 'Troféu', customer: 'Bia', units: 1, unitPrice: 80,
    issuedOn: day, validUntil: '2026-12-10', dueDate: '2026-12-12' }] };
  assert.equal(approveProposal(data, 'p', 'o', at)?.orders[0].status, 'file');
});

test('mensagens prontas usam a etapa, o saldo e a chave Pix', () => {
  const settings = { pixKey: 'pix@buzzy.com', depositPercent: 40 };
  const [first] = orderMessages(order(), settings);
  assert.equal(first.id, 'file');
  assert.match(first.text, /Olá, Ana![\s\S]+sinal de R\$\s?40,00[\s\S]+pix@buzzy\.com/);
  const ready = orderMessages(order({ status: 'ready', payments: [{ id: 'p', date: day, amount: 40, method: 'pix' }] }), settings);
  assert.equal(ready[0].id, 'ready');
  assert.match(ready[0].text, /Falta acertar R\$\s?60,00/);
  assert.equal(ready[1].id, 'payment');
  const paid = orderMessages(order({ status: 'ready', payments: [{ id: 'p', date: day, amount: 100, method: 'pix' }] }), settings);
  assert.doesNotMatch(paid[0].text, /Falta|Pix/);
  assert.ok(!paid.some(message => message.id === 'payment'));
});

test('pendências avisam sobre entregue sem pagamento e arquivo já fatiado', () => {
  const data: Data = { ...initial(), orders: [
    order({ id: 'a', status: 'delivered', payments: [] }),
    order({ id: 'legacy', status: 'delivered' }),
    order({ id: 'b', status: 'delivered', payments: [{ id: 'p', date: day, amount: 100, method: 'pix' }] }),
    order({ id: 'c', checklist: { file: true, sliced: true } }),
    order({ id: 'd', status: 'ready', payments: [{ id: 'p', date: day, amount: 30, method: 'pix' }] })
  ] };
  const items = attentionItems(data, day);
  const receive = items.find(item => item.id === 'receive-a');
  assert.equal(receive?.severity, 'high');
  assert.ok(!items.some(item => item.id === 'receive-b'));
  assert.ok(items.some(item => item.id === 'file-c'));
  assert.match(items.find(item => item.id === 'ready-d')!.detail, /Falta receber R\$\s?70,00/);
  const pipeline = openOrders(data.orders);
  assert.ok(!items.some(item => item.id === 'receive-legacy'));
  assert.equal(pipeline.receivable, 270);
  assert.equal(pipeline.deposits, 30);
  assert.equal(pipeline.unpaidDelivered, 1);
});

test('a fila de impressão conta o tempo das encomendas em Arquivo', () => {
  const data: Data = { ...initial(), orders: [order({ id: 'a' }), order({ id: 'b', status: 'queued' })] };
  const queue = printQueue(data, day);
  assert.equal(queue.totalMinutes, 480);
  assert.equal(queue.entries.size, 2);
});

test('orçamento rápido usa prazo e validade padrão e numera em sequência', () => {
  assert.deepEqual(proposalDates({}, day), { dueDate: '2026-12-13', validUntil: '2026-12-13' });
  assert.deepEqual(proposalDates({ leadDays: 3, validityDays: 10 }, day), { dueDate: '2026-12-09', validUntil: '2026-12-09' });
  assert.deepEqual(proposalDates({ leadDays: 15, validityDays: 5 }, day), { dueDate: '2026-12-21', validUntil: '2026-12-11' });
  const data = { ...initial(), proposals: [{ id: 'x', number: 4, name: 'A', customer: 'B', units: 1, unitPrice: 1,
    issuedOn: day, validUntil: day, dueDate: day }] };
  const proposal = quickProposal(data, {
    name: 'Chaveiro', units: 10, unitPrice: 7.5, productionPlan: { units: 10, inputs },
    pricing: { cost: 20, rate: { fee: 0, fixed: 0, confirmed: true }, minimumMargin: 30 }
  }, '  Carla   Dias ', day, 'novo');
  assert.equal(proposal.number, 5);
  assert.equal(proposal.customer, 'Carla Dias');
  assert.equal(proposal.validUntil, '2026-12-13');
  assert.ok(!('pricing' in proposal));
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify({ ...data, proposals: [...data.proposals, proposal] }))));
  assert.match(proposalMessage(proposal, { pixKey: 'chave-pix', depositPercent: 50 }), /sinal de 50% \(R\$\s?37,50\) via Pix: chave-pix/);
  assert.doesNotMatch(proposalMessage(proposal, { depositPercent: 0 }), /sinal|Pix/);
});
