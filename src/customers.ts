import type { Customer, Data } from './data';
import { searchKey, today } from './format';
import { proposalState } from './proposal-state';
import { orderPayment } from './orders';

export const customerKey = (name: string) => searchKey(name.trim().replace(/\s+/g, ' '));

export function findCustomer(customers: readonly Customer[], name?: string) {
  if (!name) return undefined;
  const key = customerKey(name);
  return customers.find(customer => customerKey(customer.name) === key);
}

export function addCustomerNames(customers: Customer[], names: readonly string[], newId: () => string) {
  let result = customers;
  for (const name of names) {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean || findCustomer(result, clean)) continue;
    result = [...result, { id: newId(), name: clean }];
  }
  return result;
}

/** Renames a customer and the orders and proposals that use the previous name. */
export function updateCustomer(data: Data, customer: Customer): Data {
  const previous = data.customers.find(item => item.id === customer.id);
  const exists = Boolean(previous);
  const oldKey = previous && customerKey(previous.name);
  const rename = <T extends { customer?: string }>(item: T): T =>
    oldKey && item.customer && customerKey(item.customer) === oldKey && item.customer !== customer.name
      ? { ...item, customer: customer.name } : item;
  return {
    ...data,
    customers: exists ? data.customers.map(item => item.id === customer.id ? customer : item) : [...data.customers, customer],
    orders: data.orders.map(rename),
    proposals: data.proposals.map(rename)
  };
}

export function customerSummaries(data: Data, day = today()) {
  return data.customers.map(customer => {
    const key = customerKey(customer.name);
    const orders = data.orders.filter(order => order.customer && customerKey(order.customer) === key);
    const proposals = data.proposals.filter(proposal => customerKey(proposal.customer) === key);
    const delivered = orders.filter(order => order.status === 'delivered');
    const cents = (value: number) => Math.round(value * 100);
    // Every order counts, not only the delivered ones: what the customer has ordered, and how much of it came in.
    const total = orders.reduce((sum, order) => sum + cents(order.total), 0) / 100;
    const paid = orders.reduce((sum, order) => sum + cents(orderPayment(order).paid), 0) / 100;
    const last = [...orders.map(order => order.updatedAt.slice(0, 10)), ...proposals.map(proposal => proposal.issuedOn)]
      .sort().at(-1);
    return {
      customer, orders: orders.length, open: orders.length - delivered.length,
      // Each order owes its own balance: paying more on one order does not settle another.
      total, paid, receivable: orders.reduce((sum, order) => sum + cents(orderPayment(order).balance), 0) / 100,
      proposals: proposals.length, pendingProposals: proposals.filter(proposal => proposalState(proposal, day) === 'open').length,
      lastActivity: last, recurring: orders.length > 1
    };
  });
}

/** Brazilian numbers without the country code get +55. */
export function whatsappNumber(phone?: string) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (digits.length === 10 || digits.length === 11) return '55' + digits;
  return digits;
}

export function whatsappLink(message: string, phone?: string) {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(message)}`;
}

/** A bare username, an @handle or an Instagram profile URL. */
export function instagramUsername(value: string) {
  const input = value.trim();
  const profile = input.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]+)\/?(?:[?#].*)?$/i);
  const username = (profile?.[1] ?? input.replace(/^@/, '')).toLowerCase();
  return /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/.test(username) ? username : undefined;
}
