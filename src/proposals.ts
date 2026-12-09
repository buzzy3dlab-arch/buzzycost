import type { Data, Order, Product, Proposal, ProposalItem } from './data';
import { displayDate, money, searchKey } from './format';
import { DEFAULT_DEPOSIT_PERCENT, initialOrderStage, itemsTitle, spreadTotal } from './orders';
import { evaluateRevenue, quoteCopySafety } from './pricing';
import { allocateReadyUnits, readyStocks } from './supplies';
import { addDays, proposalState } from './proposal-state';

export { addDays, PROPOSAL_DECLINE_DAYS, proposalState, type ProposalState } from './proposal-state';

/** Same rule as customerKey in customers.ts, kept here so the two modules don't import each other. */
const customerKey = (name: string) => searchKey(name.trim().replace(/\s+/g, ' '));

export type ProposalPricing = {
  cost: number;
  rate: { fee: number; fixed: number; confirmed: boolean };
  minimumMargin: number;
  currentCosts?: boolean;
  feesFromSavedQuote?: boolean;
};
export type ProposalSeed = Pick<Proposal, 'productId' | 'name' | 'units' | 'unitPrice' | 'description' | 'productionPlan' | 'items'> & {
  pricing: ProposalPricing;
  /** Prefills the customer in the editor; not stored on the seed's proposal. */
  customer?: string;
};

const itemSubtotal = (item: Pick<ProposalItem, 'unitPrice' | 'units'>) => Math.round(item.unitPrice * 100) * item.units / 100;

/** The pieces of a proposal; a single-piece proposal is its own only item. */
function proposalItems(proposal: Pick<Proposal, 'id' | 'productId' | 'name' | 'units' | 'unitPrice' | 'productionPlan' | 'items'>): ProposalItem[] {
  if (proposal.items?.length) return proposal.items;
  return [{ id: proposal.id, productId: proposal.productId, name: proposal.name, units: proposal.units,
    unitPrice: proposal.unitPrice, productionPlan: proposal.productionPlan }];
}

/**
 * Pieces sold together pay one channel: the one of the last piece calculated, which is the one on screen.
 * Every piece takes its channel and payment, so the order and its sale charge the fees once, on the whole total.
 */
export function sameChannel(seeds: readonly ProposalSeed[]): ProposalSeed[] {
  const last = seeds.at(-1)?.productionPlan?.inputs;
  if (seeds.length < 2 || !last) return [...seeds];
  return seeds.map(seed => seed.productionPlan ? { ...seed, productionPlan: { ...seed.productionPlan,
    inputs: { ...seed.productionPlan.inputs, channelId: last.channelId, shop: last.shop } } } : seed);
}

/** One seed for several calculated pieces: costs add up and the channel of the last piece sets the fees, once for the whole total. */
export function combineSeeds(all: readonly ProposalSeed[]): ProposalSeed {
  if (all.length === 1) return all[0];
  const seeds = sameChannel(all);
  const items: ProposalItem[] = seeds.map((seed, index) => ({ id: `item-${index + 1}`, productId: seed.productId, name: seed.name,
    units: seed.units, unitPrice: seed.unitPrice, productionPlan: seed.productionPlan }));
  const total = items.reduce((acc, item) => acc + itemSubtotal(item), 0);
  const units = items.reduce((acc, item) => acc + item.units, 0);
  return {
    name: itemsTitle(items), units, unitPrice: Math.round(total / units * 100) / 100, items,
    pricing: { ...seeds[seeds.length - 1].pricing, cost: seeds.reduce((acc, seed) => acc + seed.pricing.cost, 0),
      minimumMargin: Math.max(...seeds.map(seed => seed.pricing.minimumMargin)) }
  };
}

export function proposalNumber(proposal: Pick<Proposal, 'id' | 'number' | 'issuedOn'>) {
  return proposal.number
    ? `BZ-${proposal.issuedOn.slice(0, 4)}-${String(proposal.number).padStart(4, '0')}`
    : `BZ-${proposal.id.slice(0, 8).toUpperCase()}`;
}

export const nextProposalNumber = (proposals: readonly Pick<Proposal, 'number'>[]) =>
  proposals.reduce((highest, proposal) => Math.max(highest, proposal.number ?? 0), 0) + 1;

/** Default delivery and validity dates for a proposal issued on `day`, from the settings. */
export function proposalDates(settings: Pick<Data['settings'], 'leadDays' | 'validityDays'>, day: string) {
  const dueDate = addDays(day, settings.leadDays ?? 7);
  const validUntil = addDays(day, settings.validityDays ?? 7);
  return { dueDate, validUntil: validUntil > dueDate ? dueDate : validUntil };
}

/** A proposal ready to send, straight from the Calculadora, with the default dates. */
export function quickProposal(data: Pick<Data, 'proposals' | 'settings'>, seed: ProposalSeed, customer: string, day: string, id: string): Proposal {
  const { pricing: _pricing, customer: _customer, ...reference } = seed;
  return {
    ...reference, id, number: nextProposalNumber(data.proposals), customer: customer.trim().replace(/\s+/g, ' '),
    issuedOn: day, ...proposalDates(data.settings, day)
  };
}

/** Proposals waiting for the customer: expiring within two days or already expired. */
export function proposalFollowUp(proposal: Proposal, day: string) {
  if (proposalState(proposal, day) !== 'open') return null;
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
export const proposalSubtotal = (proposal: Pick<Proposal, 'unitPrice' | 'units' | 'items'>) => proposal.items?.length
  ? proposal.items.reduce((acc, item) => acc + Math.round(itemSubtotal(item) * 100), 0) / 100
  : itemSubtotal(proposal);
export const proposalTotal = (proposal: Pick<Proposal, 'unitPrice' | 'units' | 'total' | 'items'>) =>
  proposal.total ?? proposalSubtotal(proposal);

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


export function proposalStatus(proposal: Proposal, day: string) {
  if (proposal.orderId) return 'Aprovado';
  if (proposalState(proposal, day) === 'declined') return 'Não aprovado';
  return proposal.validUntil < day ? 'Validade encerrada' : 'Aguardando aprovação';
}

export function proposalMessage(proposal: Proposal, settings: Pick<Data['settings'], 'pixKey' | 'depositPercent'> = {}) {
  const total = proposalTotal(proposal);
  const percent = settings.depositPercent ?? DEFAULT_DEPOSIT_PERCENT;
  const deposit = Math.round(total * percent) / 100;
  const payment = percent > 0 && deposit > 0
    ? `Para iniciar, peço um sinal de ${percent < 100 ? `${percent}% (${money(deposit)})` : money(deposit)}` +
      `${settings.pixKey ? ` via Pix: ${settings.pixKey}` : ''}.`
    : settings.pixKey ? `Pagamento via Pix: ${settings.pixKey}.` : '';
  const lines = proposal.items?.length
    ? [proposal.items.map(item => `• ${item.name} · ${item.units} un. · ${money(itemSubtotal(item))}`).join('\n'),
      total < proposalSubtotal(proposal) ? `Total com desconto: ${money(total)}` : `Total: ${money(total)}`]
    : [`${proposal.name} · ${proposal.units} un. · Total ${money(total)}`];
  return [
    `Olá, ${proposal.customer}! Segue o orçamento ${proposalNumber(proposal)} da Buzzy 3D Lab.`,
    ...lines,
    `Entrega prevista em ${displayDate(proposal.dueDate)}. Válido até ${displayDate(proposal.validUntil)}.`,
    'Para aprovar, responda a esta mensagem.',
    payment
  ].filter(Boolean).join('\n\n');
}

/** Deletes a quote. An order created from it stays on the board. */
export function deleteProposal(data: Data, proposalId: string): Data {
  return { ...data, proposals: data.proposals.filter(item => item.id !== proposalId) };
}

/** Quotes of a customer still waiting for an answer, newest first: offered when an order is created by hand. */
export function openProposalsFor(data: Data, customer: string, day: string) {
  const key = customerKey(customer);
  if (!key) return [];
  return data.proposals.filter(item => customerKey(item.customer) === key && proposalState(item, day) === 'open')
    .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || (b.number ?? 0) - (a.number ?? 0));
}

/** Orders of the quote's customer that no quote points to yet: the order may have been created by hand. */
export function linkableOrders(data: Data, proposal: Proposal) {
  const key = customerKey(proposal.customer);
  const linked = new Set(data.proposals.flatMap(item => item.orderId ? [item.orderId] : []));
  return data.orders.filter(order => order.customer && customerKey(order.customer) === key && !linked.has(order.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The customer approved and the order already exists: marks the quote approved without creating another order. */
export function linkProposalToOrder(data: Data, proposalId: string, orderId: string): Data | null {
  const proposal = data.proposals.find(item => item.id === proposalId);
  if (!proposal || proposal.orderId || !linkableOrders(data, proposal).some(order => order.id === orderId)) return null;
  return { ...data, proposals: data.proposals.map(item => item.id === proposalId ? { ...item, orderId } : item) };
}

export function approveProposal(data: Data, proposalId: string, orderId: string, updatedAt: string): Data | null {
  const proposal = data.proposals.find(item => item.id === proposalId);
  if (!proposal || proposal.orderId || data.orders.some(item => item.id === orderId)) return null;
  const total = proposalTotal(proposal);
  const pieces = proposalItems(proposal);
  const shares = spreadTotal(pieces.map(itemSubtotal), total);
  const ready = allocateReadyUnits(pieces, readyStocks(data));
  const items = pieces.map((item, index) => ({ id: item.id, productId: item.productId, name: item.name, units: item.units,
    total: shares[index], productionPlan: item.productionPlan, ...(ready[index] ? { readyUnits: ready[index] } : {}) }));
  const order: Order = {
    id: orderId, name: proposal.name, customer: proposal.customer, units: proposal.units, total,
    productId: proposal.productId, dueDate: proposal.dueDate, productionPlan: proposal.productionPlan,
    ...(items.length > 1 ? { items, productId: undefined, productionPlan: undefined } : ready[0] ? { readyUnits: ready[0] } : {}),
    ...(proposal.description ? { notes: proposal.description } : {}),
    status: items.every(item => item.readyUnits === item.units) ? 'ready'
      : items.every(item => item.productId) ? initialOrderStage(items[0].productId) : 'file',
    payments: [], updatedAt
  };
  return {
    ...data, orders: [...data.orders, order],
    proposals: data.proposals.map(item => item.id === proposalId ? { ...item, orderId } : item)
  };
}
