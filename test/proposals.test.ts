import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Proposal } from '../src/data.ts';
import { addDays, approveProposal, proposalMessage, proposalStatus, proposalTotal } from '../src/proposals.ts';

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
    dueDate: proposal.dueDate, productionPlan: proposal.productionPlan, status: 'queued', updatedAt: '2026-12-04T10:00:00.000Z'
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
