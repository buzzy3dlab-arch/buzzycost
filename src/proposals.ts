import type { Data, Order, Product, Proposal } from './data';
import { displayDate, money } from './format';
import { evaluateRevenue, quoteCopySafety } from './pricing';

export type ProposalPricing = {
  cost: number;
  rate: { fee: number; fixed: number; confirmed: boolean };
  minimumMargin: number;
  currentCosts?: boolean;
  feesFromSavedQuote?: boolean;
};
export type ProposalSeed = Pick<Proposal, 'productId' | 'name' | 'units' | 'unitPrice' | 'description' | 'productionPlan'> & {
  pricing: ProposalPricing;
};

export function proposalNumber(proposal: Pick<Proposal, 'id' | 'number' | 'issuedOn'>) {
  return proposal.number
    ? `BZ-${proposal.issuedOn.slice(0, 4)}-${String(proposal.number).padStart(4, '0')}`
    : `BZ-${proposal.id.slice(0, 8).toUpperCase()}`;
}

export const nextProposalNumber = (proposals: readonly Pick<Proposal, 'number'>[]) =>
  proposals.reduce((highest, proposal) => Math.max(highest, proposal.number ?? 0), 0) + 1;

/** Proposals waiting for the customer: expiring within two days or already expired. */
export function proposalFollowUp(proposal: Proposal, day: string) {
  if (proposal.orderId) return null;
  if (proposal.validUntil < day) return 'expired' as const;
  return proposal.validUntil <= addDays(day, 2) ? 'expiring' as const : null;
}

export function proposalFollowUpMessage(proposal: Proposal) {
  return [
    `Olá, ${proposal.customer}! Tudo bem?`,
    `Passando para saber se conseguiu avaliar o orçamento ${proposalNumber(proposal)} de ${proposal.name} (${money(proposalTotal(proposal))}).`,
    `Ele vale até ${displayDate(proposal.validUntil)}. Posso ajudar com alguma dúvida?`
  ].join('\n\n');
}
export const proposalTotal = (proposal: Pick<Proposal, 'unitPrice' | 'units' | 'total'>) =>
  proposal.total ?? Math.round(proposal.unitPrice * 100) * proposal.units / 100;

export function proposalSeed(product: Product, pricing: ProposalPricing): ProposalSeed {
  return {
    productId: product.id, name: product.name, units: product.units, unitPrice: Math.round(product.price * 100) / 100,
    description: product.description, productionPlan: product.inputs ? { units: product.units, inputs: product.inputs } : undefined, pricing
  };
}

export function evaluateProposalPrice(value: string, { cost, rate, minimumMargin }: ProposalPricing) {
  const total = Number(value);
  if (!value.trim() || !Number.isFinite(total) || total < 0 || total > 1e12 || total !== Math.round(total * 100) / 100) return null;
  const sale = evaluateRevenue(total, cost, rate, minimumMargin);
  return { ...sale, safety: quoteCopySafety(sale) };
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
    `Olá, ${proposal.customer}! Segue o orçamento ${proposalNumber(proposal)} da Buzzy 3D Lab.`,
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
