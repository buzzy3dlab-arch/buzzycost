import type { Order, OrderItem, Product, Sale } from './data';
import { orderPayment, spreadTotal } from './orders';

export function summarizeSales(sales: Sale[]) {
  const totals = { revenue: 0, cost: 0, fees: 0 };
  for (const sale of sales) {
    totals.revenue += sale.revenue;
    totals.cost += sale.cost;
    totals.fees += sale.fees;
  }
  const profit = totals.revenue - totals.cost - totals.fees;
  return { ...totals, profit, margin: totals.revenue ? profit / totals.revenue * 100 : 0 };
}

export function monthlySales(sales: Sale[]) {
  const months = new Map<string, Sale[]>();
  for (const sale of sales) {
    const month = sale.date.slice(0, 7);
    const current = months.get(month);
    if (current) current.push(sale);
    else months.set(month, [sale]);
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([key, entries]) => ({
    month: key.slice(5) + '/' + key.slice(0, 4),
    ...summarizeSales(entries)
  }));
}

export type SalesPeriod = { from: string; until: string };
export type SalesPreset = 'all' | 'current-month' | 'previous-month';

export function salesPeriod(preset: SalesPreset, reference: string): SalesPeriod {
  if (preset === 'all') return { from: '', until: '' };
  const [year, month] = reference.split('-').map(Number);
  const monthIndex = month - (preset === 'current-month' ? 1 : 2);
  return {
    from: new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 10),
    until: new Date(Date.UTC(year, monthIndex + 1, 0)).toISOString().slice(0, 10)
  };
}

const searchName = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLocaleLowerCase('pt-BR');

type SoldPiece = Pick<Sale, 'name' | 'units' | 'revenue' | 'cost' | 'fees'>;

/**
 * The pieces of one sale. A sale of an order with several pieces is split by piece: each takes its own value,
 * a share of the cost in proportion to what each piece costs to make (`pieceCost`, else its value) and a share
 * of the fees in proportion to its value, so the parts add up to the sale.
 */
export function salePieces(sale: Sale, order: Order | undefined, pieceCost?: (order: Order, item: OrderItem) => number): SoldPiece[] {
  const items = order?.items;
  if (!order || !items || items.length < 2) return [sale];
  const revenues = spreadTotal(items.map(item => item.total), sale.revenue);
  const weights = items.map(item => {
    const cost = pieceCost?.(order, item) ?? 0;
    return Number.isFinite(cost) && cost > 0 ? cost : 0;
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const share = (index: number) => totalWeight > 0 ? weights[index] / totalWeight
    : sale.revenue > 0 ? revenues[index] / sale.revenue : 1 / items.length;
  const feeShare = (index: number) => sale.revenue > 0 ? revenues[index] / sale.revenue : 1 / items.length;
  return items.map((item, index) => ({ name: item.name, units: item.units, revenue: revenues[index],
    cost: sale.cost * share(index), fees: sale.fees * feeShare(index) }));
}

/** Pieces that brought the most profit in the given sales; an order with several pieces counts each piece apart. */
export function topSellers(sales: Sale[], limit = 5, orders: readonly Order[] = [], pieceCost?: (order: Order, item: OrderItem) => number) {
  const byId = new Map(orders.map(order => [order.id, order]));
  const groups = new Map<string, { name: string; units: number; revenue: number; profit: number }>();
  for (const sale of sales) {
    for (const piece of salePieces(sale, sale.orderId ? byId.get(sale.orderId) : undefined, pieceCost)) {
      const key = searchName(piece.name);
      const group = groups.get(key) ?? { name: piece.name, units: 0, revenue: 0, profit: 0 };
      group.units += piece.units;
      group.revenue += piece.revenue;
      group.profit += piece.revenue - piece.cost - piece.fees;
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => b.profit - a.profit).slice(0, limit);
}

/** Catalog pieces ranked by profit per printing hour at the saved price. */
export function hourlyRanking(products: Product[], limit = 5) {
  return products.flatMap(product => {
    const minutes = product.inputs?.minutes ?? 0;
    if (minutes <= 0) return [];
    const profit = product.price * product.units - product.fees - product.cost;
    return [{ id: product.id, name: product.name, perHour: profit / (minutes / 60), profit }];
  }).sort((a, b) => b.perHour - a.perHour).slice(0, limit);
}

export function openOrders(orders: Order[]) {
  const open = orders.filter(order => order.status !== 'delivered');
  const cents = (value: number) => Math.round(value * 100);
  const receivable = orders.reduce((sum, order) => sum + cents(orderPayment(order).balance), 0) / 100;
  const deposits = open.reduce((sum, order) => sum + cents(orderPayment(order).paid), 0) / 100;
  const unpaidDelivered = orders.filter(order => order.status === 'delivered' && orderPayment(order).balance > 0).length;
  return { count: open.length, total: open.reduce((sum, order) => sum + order.total, 0), receivable, deposits, unpaidDelivered };
}
