import type { Order, Product, Sale } from './data';
import { orderPayment } from './orders';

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

/** Products that brought the most profit in the given sales. */
export function topSellers(sales: Sale[], limit = 5) {
  const groups = new Map<string, { name: string; units: number; revenue: number; profit: number }>();
  for (const sale of sales) {
    const key = searchName(sale.name);
    const group = groups.get(key) ?? { name: sale.name, units: 0, revenue: 0, profit: 0 };
    group.units += sale.units;
    group.revenue += sale.revenue;
    group.profit += sale.revenue - sale.cost - sale.fees;
    groups.set(key, group);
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
