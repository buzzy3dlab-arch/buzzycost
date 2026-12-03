import type { Data, Order, Product, Proposal } from './data';
import { displayDate, money } from './format';

export type ProposalSeed = Pick<Proposal, 'productId' | 'name' | 'units' | 'unitPrice' | 'description' | 'productionPlan'>;

export const proposalNumber = (id: string) => `BZ-${id.slice(0, 8).toUpperCase()}`;
export const proposalTotal = (proposal: Pick<Proposal, 'unitPrice' | 'units'>) =>
  Math.round(proposal.unitPrice * 100) * proposal.units / 100;

export function proposalSeed(product: Product): ProposalSeed {
  return {
    productId: product.id, name: product.name, units: product.units, unitPrice: Math.round(product.price * 100) / 100,
    description: product.description, productionPlan: product.inputs ? { units: product.units, inputs: product.inputs } : undefined
  };
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function proposalStatus(proposal: Proposal, day: string) {
  if (proposal.orderId) return 'Aprovado';
  return proposal.validUntil < day ? 'Validade encerrada' : 'Aguardando aprovação';
}

export function proposalMessage(proposal: Proposal) {
  return [
    `Olá, ${proposal.customer}! Segue o orçamento ${proposalNumber(proposal.id)} da Buzzy 3D Lab.`,
    `${proposal.name} · ${proposal.units} un. · Total ${money(proposalTotal(proposal))}`,
    `Entrega prevista em ${displayDate(proposal.dueDate)}. Válido até ${displayDate(proposal.validUntil)}.`,
    'Para aprovar, responda a esta mensagem.'
  ].join('\n\n');
}

export function approveProposal(data: Data, proposalId: string, orderId: string, updatedAt: string): Data | null {
  const proposal = data.proposals.find(item => item.id === proposalId);
  if (!proposal || proposal.orderId || data.orders.some(item => item.id === orderId)) return null;
  const order: Order = {
    id: orderId, name: proposal.name, customer: proposal.customer, units: proposal.units, total: proposalTotal(proposal),
    productId: proposal.productId, dueDate: proposal.dueDate, productionPlan: proposal.productionPlan,
    status: 'queued', updatedAt
  };
  return {
    ...data, orders: [...data.orders, order],
    proposals: data.proposals.map(item => item.id === proposalId ? { ...item, orderId } : item)
  };
}
