import type { Order, OrderPayment } from './data';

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
export type ChecklistStep = typeof checklistSteps[number]['id'];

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
