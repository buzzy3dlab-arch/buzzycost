import type { Product } from '../data';

/** Shortcuts between sections, so each record leads to the ones related to it. */
export type Links = {
  /** `details: false` only highlights the card, e.g. right after creating the order. */
  openOrder: (id: string, details?: boolean) => void;
  openCustomer: (name: string) => void;
  openProduct: (id: string) => void;
  openProposal: (id: string) => void;
  newOrder: (seed: { product?: Product; customer?: string }) => void;
};

export type Focus = { id: string; nonce: number; details?: boolean } | null;
