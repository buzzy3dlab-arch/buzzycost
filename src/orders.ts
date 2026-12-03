import type { Order } from './data';

export const orderStages = ['queued', 'printing', 'ready', 'delivered'] as const;
export type OrderStage = typeof orderStages[number];

export const orderStageNames: Record<OrderStage, string> = {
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
  const groups: Record<OrderStage, Order[]> = { queued: [], printing: [], ready: [], delivered: [] };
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
  return orders.map(order => order.id === id ? { ...order, status, updatedAt } : order);
}
