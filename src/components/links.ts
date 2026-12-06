import type { Product } from '../data';

/** Shortcuts between sections, so each record leads to the ones related to it. */
export type Links = {
  openOrder: (id: string) => void;
  openCustomer: (name: string) => void;
  openProduct: (id: string) => void;
  openProposal: (id: string) => void;
  newOrder: (seed: { product?: Product; customer?: string }) => void;
};

export type Focus = { id: string; nonce: number } | null;
