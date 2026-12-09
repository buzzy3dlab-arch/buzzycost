import type { Proposal } from './data';

// No runtime imports: data.ts loads customers.ts, which needs these rules.

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Days after the validity ends with no answer before a quote counts as not approved and stops asking for a reminder. */
export const PROPOSAL_DECLINE_DAYS = 7;

export type ProposalState = 'open' | 'approved' | 'declined';
export function proposalState(proposal: Proposal, day: string): ProposalState {
  if (proposal.orderId) return 'approved';
  return addDays(proposal.validUntil, PROPOSAL_DECLINE_DAYS) < day ? 'declined' : 'open';
}
