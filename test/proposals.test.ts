import assert from 'node:assert/strict';
import test from 'node:test';
import { customerSummaries } from '../src/customers.ts';
import { initial, parseData, type Order, type Proposal } from '../src/data.ts';
import { addDays, approveProposal, deleteProposal, openProposalsFor, proposalFollowUp, proposalState, linkableOrders, linkProposalToOrder, evaluateProposalPrice, proposalMessage, proposalStatus, proposalTotal } from '../src/proposals.ts';

const proposal: Proposal = {
  id: 'abcdef12-1234-4123-8123-123456789012', productId: 'peca', name: 'Suporte', customer: 'Joana',
  units: 3, unitPrice: 19.95, issuedOn: '2026-12-03', validUntil: '2026-12-10', dueDate: '2026-12-13',
  productionPlan: { units: 3, inputs: {
    printerId: 'creality-hi', channelId: 'direct', minutes: 90, materials: [{ grams: 100, purge: 0 }],
    labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
  } }
};

test('registra uma única encomenda mantendo cliente, prazo, preço e dados de produção', () => {
  const data = { ...initial(), proposals: [proposal] };
  const converted = approveProposal(data, proposal.id, 'pedido-1', '2026-12-04T10:00:00.000Z');
  assert.ok(converted);
  assert.equal(proposalTotal(proposal), 59.85);
  assert.deepEqual(converted.orders[0], {
    id: 'pedido-1', name: 'Suporte', customer: 'Joana', units: 3, total: 59.85, productId: 'peca',
    dueDate: proposal.dueDate, productionPlan: proposal.productionPlan, status: 'queued', payments: [], updatedAt: '2026-12-04T10:00:00.000Z'
  });
  assert.equal(converted.proposals[0].orderId, 'pedido-1');
  assert.equal(approveProposal(converted, proposal.id, 'pedido-2', '2026-12-04T10:00:00.000Z'), null);
  assert.equal(data.orders.length, 0);
  assert.equal(converted.sales.length, 0);
});

test('mantém validade no calendário, sinaliza expiração e aceita backups anteriores', () => {
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  assert.equal(proposalStatus(proposal, '2026-12-10'), 'Aguardando aprovação');
  assert.equal(proposalStatus(proposal, '2026-12-11'), 'Validade encerrada');
  assert.equal(proposalStatus({ ...proposal, orderId: 'pedido-1' }, '2026-12-11'), 'Aprovado');
  const { proposals: _previous, ...oldData } = initial();
  assert.deepEqual(parseData(oldData).proposals, []);
  assert.throws(() => parseData({ ...oldData, proposals: [{ ...proposal, dueDate: '2026-12-09' }] }), /Dados inválidos/);
  assert.match(proposalMessage(proposal), /Joana[\s\S]+BZ-ABCDEF12[\s\S]+59,85[\s\S]+13\/12\/2026/);
});

test('mantém o total negociado com centavos no orçamento e na encomenda', () => {
  const negotiated = { ...proposal, total: 49.99 };
  const data = parseData(JSON.parse(JSON.stringify({ ...initial(), proposals: [negotiated] })));
  assert.equal(proposalTotal(data.proposals[0]), 49.99);
  assert.equal(proposalTotal(proposal), 59.85);
  assert.match(proposalMessage(data.proposals[0]), /49,99/);
  assert.doesNotMatch(proposalMessage(data.proposals[0]), /19,95|59,85/);
  assert.equal(approveProposal(data, proposal.id, 'pedido-3', '2026-12-04T10:00:00.000Z')?.orders[0].total, 49.99);
  assert.throws(() => parseData({ ...data, proposals: [{ ...negotiated, total: 49.999 }] }), /Dados inválidos/);
});

test('avalia perda e margem com taxa e tarifa fixa sobre o valor negociado', () => {
  const pricing = { cost: 30, rate: { fee: 7, fixed: 1, confirmed: true }, minimumMargin: 40 };
  assert.equal(evaluateProposalPrice('49.99', pricing)?.fees, 4.5);
  assert.equal(evaluateProposalPrice('49.99', pricing)?.safety, 'below-margin');
  assert.equal(evaluateProposalPrice('10', pricing)?.safety, 'loss');
  assert.equal(evaluateProposalPrice('80', pricing)?.safety, 'eligible');
  assert.equal(evaluateProposalPrice('49.999', pricing), null);
  assert.equal(evaluateProposalPrice('', pricing), null);
});

test('liga o orçamento a uma encomenda feita à mão, exclui orçamento e soma o total do cliente', () => {
  const quote = (id: string, extra: Partial<Proposal> = {}): Proposal => ({ id, name: 'Copo Monster GARRA', customer: 'Rafael Sanches',
    units: 1, unitPrice: 100, issuedOn: '2026-12-01', validUntil: '2026-12-10', dueDate: '2026-12-16', ...extra });
  const order = (id: string, total: number, extra: Partial<Order> = {}): Order => ({ id, name: `Pedido ${id}`, customer: 'rafael  sanches',
    units: 1, total, status: 'queued', updatedAt: `2026-12-0${id.length}T10:00:00.000Z`, payments: [], ...extra });
  const data = { ...initial(), customers: [{ id: 'c', name: 'Rafael Sanches' }],
    orders: [order('a', 100), order('bb', 180, { payments: [{ id: 'x', date: '2026-12-05', amount: 90, method: 'pix' }] }),
      order('ccc', 160, { status: 'delivered', payments: undefined }), order('z', 50, { customer: 'Outra pessoa' })],
    proposals: [quote('q1'), quote('q2', { orderId: 'bb' })] };
  assert.doesNotThrow(() => parseData(data));

  assert.deepEqual(linkableOrders(data, data.proposals[0]).map(item => item.id), ['ccc', 'a'], 'sem a ligada e sem a de outro cliente');
  const linked = linkProposalToOrder(data, 'q1', 'a')!;
  assert.equal(linked.proposals[0].orderId, 'a');
  assert.equal(linked.orders.length, data.orders.length, 'não cria outra encomenda');
  assert.equal(proposalStatus(linked.proposals[0], '2026-12-09'), 'Aprovado');
  assert.equal(linkProposalToOrder(data, 'q1', 'bb'), null, 'encomenda já ligada a outro orçamento');
  assert.equal(linkProposalToOrder(data, 'q1', 'z'), null, 'encomenda de outro cliente');
  assert.equal(linkProposalToOrder(linked, 'q1', 'ccc'), null, 'orçamento já aprovado');

  const removed = deleteProposal(data, 'q2');
  assert.deepEqual(removed.proposals.map(item => item.id), ['q1']);
  assert.equal(removed.orders.length, data.orders.length, 'a encomenda do orçamento continua');

  const [summary] = customerSummaries(data, '2026-12-09');
  assert.equal(summary.total, 440, 'todas as encomendas, não só as entregues');
  assert.equal(summary.paid, 250, 'sinal de 90 + entregue antiga considerada paga');
  assert.equal(summary.receivable, 190);
  assert.equal(summary.pendingProposals, 1);
});

test('orçamento sem resposta 7 dias depois da validade vira não aprovado e sai dos lembretes', () => {
  const quote = (id: string, validUntil: string, extra: Partial<Proposal> = {}): Proposal => ({ id, name: 'Vaso', customer: 'Bia',
    units: 1, unitPrice: 50, issuedOn: '2026-11-01', validUntil, dueDate: '2026-12-31', ...extra });
  const day = '2026-12-09';
  assert.equal(proposalState(quote('a', '2026-12-10'), day), 'open');
  assert.equal(proposalState(quote('b', '2026-12-02'), day), 'open', 'vencido há 7 dias ainda espera');
  assert.equal(proposalFollowUp(quote('b', '2026-12-02'), day), 'expired');
  const old = quote('c', '2026-12-01');
  assert.equal(proposalState(old, day), 'declined');
  assert.equal(proposalStatus(old, day), 'Não aprovado');
  assert.equal(proposalFollowUp(old, day), null);
  assert.equal(proposalState(quote('d', '2026-11-01', { orderId: 'x' }), day), 'approved');
  const data = { ...initial(), proposals: [quote('a', '2026-12-10'), old, quote('e', '2026-12-12', { customer: 'Outra' }),
    quote('f', '2026-12-11', { issuedOn: '2026-11-05', customer: ' BIA ' })] };
  assert.deepEqual(openProposalsFor(data, 'bia', day).map(item => item.id), ['f', 'a']);
  assert.deepEqual(openProposalsFor(data, '  ', day), []);
});
