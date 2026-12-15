import type { OrderItem } from './data';
import { sameChannel, type ProposalSeed } from './proposals';

/** Pieces already calculated for one customer, waiting to be sent together. Kept on this device only. */
export type Basket = { customer: string; items: ProposalSeed[] };

export const emptyBasket = (customer = ''): Basket => ({ customer, items: [] });
const basketKey = (userId: string) => `buzzycost:basket:v1:${userId}`;

export function readBasket(userId: string | null): Basket {
  if (!userId) return emptyBasket();
  try {
    const raw = JSON.parse(window.localStorage.getItem(basketKey(userId)) ?? 'null') as Basket | null;
    if (!raw || typeof raw.customer !== 'string' || !Array.isArray(raw.items)) return emptyBasket();
    const items = raw.items.filter(item => item && typeof item.name === 'string' && Number.isSafeInteger(item.units) &&
      typeof item.unitPrice === 'number' && item.pricing && typeof item.pricing.cost === 'number');
    return { customer: raw.customer.slice(0, 160), items: items.slice(0, 49) };
  } catch {
    return emptyBasket();
  }
}

export function writeBasket(userId: string | null, basket: Basket) {
  if (!userId) return;
  try {
    if (basket.items.length || basket.customer) window.localStorage.setItem(basketKey(userId), JSON.stringify(basket));
    else window.localStorage.removeItem(basketKey(userId));
  } catch {
    // The basket still works for this visit if the browser restricts local storage.
  }
}

/** Order pieces from calculated seeds, priced at the quoted unit price. */
export const seedOrderItems = (seeds: readonly ProposalSeed[]): OrderItem[] => sameChannel(seeds).map(seed => ({
  id: crypto.randomUUID(), productId: seed.productId, name: seed.name, units: seed.units,
  total: Math.round(seed.unitPrice * 100) * seed.units / 100, productionPlan: seed.productionPlan
}));
