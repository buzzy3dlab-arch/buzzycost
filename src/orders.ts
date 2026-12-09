import type { Data, Order, OrderItem, OrderPayment } from './data';

export const orderStages = ['file', 'queued', 'printing', 'ready', 'delivered'] as const;
export type OrderStage = typeof orderStages[number];

export const orderStageNames: Record<OrderStage, string> = {
  file: 'Arquivo',
  queued: 'A produzir',
  printing: 'Em produção',
  ready: 'Pronta',
  delivered: 'Entregue'
};

export function orderDeadline(order: Pick<Order, 'dueDate' | 'status'>, day: string) {
  if (order.status === 'delivered' || !order.dueDate) return null;
  if (order.dueDate < day) return 'late';
  return order.dueDate === day ? 'today' : null;
}

export function groupOrders(orders: readonly Order[]) {
  const groups: Record<OrderStage, Order[]> = { file: [], queued: [], printing: [], ready: [], delivered: [] };
  for (const order of orders) groups[order.status].push(order);
  for (const stage of orderStages) {
    groups[stage].sort((a, b) => {
      if (stage !== 'delivered') {
        const aDue = a.dueDate ?? '9999-12-31';
        const bDue = b.dueDate ?? '9999-12-31';
        if (aDue !== bDue) return aDue.localeCompare(bDue);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }
  return groups;
}

export function moveOrder(orders: Order[], id: string, status: OrderStage, updatedAt: string) {
  const current = orders.find(order => order.id === id);
  if (!current || current.status === status) return orders;
  return orders.map(order => order.id === id ? { ...order, status, payments: order.payments ?? [], updatedAt } : order);
}

/** Pieces from a saved quote already have a file; new pieces start by preparing it. */
export const initialOrderStage = (productId?: string): OrderStage => productId ? 'queued' : 'file';

export const checklistSteps = [
  { id: 'file', name: 'Arquivo pronto' },
  { id: 'sliced', name: 'Fatiado' },
  { id: 'printed', name: 'Impresso' },
  { id: 'finished', name: 'Acabamento' },
  { id: 'packed', name: 'Embalado' }
] as const;
type ChecklistStep = typeof checklistSteps[number]['id'];

export function toggleChecklist(order: Order, step: ChecklistStep, updatedAt: string): Order {
  const checklist = { ...order.checklist, [step]: !order.checklist?.[step] };
  return { ...order, checklist, updatedAt };
}

export const checklistDone = (order: Pick<Order, 'checklist'>) =>
  checklistSteps.filter(step => order.checklist?.[step.id]).length;

/** An order in Arquivo is ready to print once the file is ready and sliced. */
export const readyToPrint = (order: Pick<Order, 'status' | 'checklist'>) =>
  order.status === 'file' && Boolean(order.checklist?.file && order.checklist?.sliced);

/** Share of the total asked up front when the settings do not say otherwise. */
export const DEFAULT_DEPOSIT_PERCENT = 50;

export const paymentMethodIds = ['pix', 'cash', 'card', 'transfer', 'other'] as const;
export const paymentMethods = [
  { id: 'pix', name: 'Pix' }, { id: 'cash', name: 'Dinheiro' }, { id: 'card', name: 'Cartão' },
  { id: 'transfer', name: 'Transferência' }, { id: 'other', name: 'Outro' }
] as const;
export type PaymentMethod = typeof paymentMethods[number]['id'];
export const paymentMethodNames = Object.fromEntries(paymentMethods.map(item => [item.id, item.name])) as Record<PaymentMethod, string>;

const cents = (value: number) => Math.round(value * 100);

/**
 * Payments are tracked once an order has a payment list. Orders delivered before payments existed
 * have none and count as paid; new orders and any order that changes stage start a list.
 */
export function orderPayment(order: Pick<Order, 'total' | 'payments' | 'status'>) {
  if (!order.payments && order.status === 'delivered') return { paid: order.total, balance: 0, status: 'paid' as const };
  const paid = (order.payments ?? []).reduce((total, payment) => total + cents(payment.amount), 0) / 100;
  const balance = Math.max(0, cents(order.total) - cents(paid)) / 100;
  const status = paid <= 0 ? 'pending' as const : balance > 0 ? 'partial' as const : 'paid' as const;
  return { paid, balance, status };
}

export const paymentStatusNames = { pending: 'A receber', partial: 'Pago em parte', paid: 'Pago' };

export function addPayment(order: Order, payment: OrderPayment, updatedAt: string): Order {
  return { ...order, payments: [...(order.payments ?? []), payment], updatedAt };
}

export function removePayment(order: Order, paymentId: string, updatedAt: string): Order {
  return { ...order, payments: (order.payments ?? []).filter(payment => payment.id !== paymentId), updatedAt };
}

/** The pieces of an order; a single-piece order is its own only item. */
export function orderItems(order: Order): OrderItem[] {
  if (order.items?.length) return order.items;
  return [{ id: order.id, productId: order.productId, name: order.name, units: order.units, total: order.total,
    productionPlan: order.productionPlan, ...(order.readyUnits ? { readyUnits: order.readyUnits } : {}),
    ...(order.profitReview ? { profitReview: order.profitReview } : {}) }];
}

/** The order as if it had only this piece, so per-piece rules (time, supplies, cost) can run on it. */
export function itemOrder(order: Order, item: OrderItem): Order {
  if (!order.items?.length) return order;
  return { ...order, ...item, id: order.id, items: undefined, profitReview: item.profitReview, failures: undefined, readyUnits: item.readyUnits,
    productId: item.productId, productionPlan: item.productionPlan };
}

/** Pieces of an order (or of one of its pieces) that still have to be printed: the rest comes from the ready stock. */
export function printUnits(order: Pick<Order, 'units' | 'readyUnits'>) {
  return Math.max(0, order.units - (order.readyUnits ?? 0));
}

/** Short title for several pieces: "Chaveiro + Vaso" or "Chaveiro + 2 peças". */
export function itemsTitle(items: readonly { name: string }[]) {
  if (items.length <= 1) return items[0]?.name ?? '';
  const title = items.length === 2 ? `${items[0].name} + ${items[1].name}` : `${items[0].name} + ${items.length - 1} peças`;
  return title.length > 160 ? `${title.slice(0, 157)}...` : title;
}

/** Splits a total across pieces in proportion to their value, keeping whole cents. */
export function spreadTotal(values: readonly number[], total: number) {
  const sum = values.reduce((acc, value) => acc + Math.round(value * 100), 0);
  const target = Math.round(total * 100);
  if (!sum) return values.map((_, index) => index === 0 ? target / 100 : 0);
  let given = 0;
  return values.map((value, index) => {
    const share = index === values.length - 1 ? target - given : Math.round(Math.round(value * 100) * target / sum);
    given += share;
    return share / 100;
  });
}

/** Builds the order fields from its pieces: one piece keeps the plain shape, several become `items`. */
export function withItems(order: Order, items: OrderItem[]): Order {
  if (items.length === 1) {
    const [item] = items;
    return { ...order, items: undefined, productId: item.productId, name: item.name, units: item.units, total: item.total,
      productionPlan: item.productionPlan, readyUnits: item.readyUnits, profitReview: item.profitReview };
  }
  const total = items.reduce((acc, item) => acc + Math.round(item.total * 100), 0) / 100;
  return { ...order, items, productId: undefined, productionPlan: undefined, profitReview: undefined, readyUnits: undefined,
    name: itemsTitle(items), units: items.reduce((acc, item) => acc + item.units, 0), total };
}

const weekdayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Deliveries for the next 7 days, with late orders apart, for a weekly view. */
export function weekAgenda(orders: readonly Order[], day: string) {
  const open = orders.filter(order => order.status !== 'delivered' && order.dueDate)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || a.name.localeCompare(b.name, 'pt-BR'));
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    const iso = date.toISOString().slice(0, 10);
    const label = index === 0 ? 'Hoje' : index === 1 ? 'Amanhã' : weekdayNames[date.getUTCDay()];
    return { date: iso, label, orders: open.filter(order => order.dueDate === iso) };
  });
  return { late: open.filter(order => order.dueDate! < day), days, later: open.filter(order => order.dueDate! > days[6].date).length };
}

/** Takes an order off the board. A quote it came from goes back to waiting for an answer. */
export function deleteOrder(data: Data, orderId: string): Data {
  return {
    ...data,
    orders: data.orders.filter(order => order.id !== orderId),
    proposals: data.proposals.map(item => item.orderId === orderId ? { ...item, orderId: undefined } : item)
  };
}
