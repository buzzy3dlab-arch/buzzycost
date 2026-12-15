import type { Data, Expense, Sale, Supply } from './data';
import { orderPayment } from './orders';
import { latestSupplyPurchase, supplyPurchaseUnitCost } from './supplies';

const cents = (value: number) => Math.round(value * 100);
export const monthOf = (day: string) => day.slice(0, 7);

export function monthBounds(month: string) {
  const [year, number] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

/** Expenses that count in a month: one-off ones dated in it and monthly ones active in it. */
export function monthExpenses(expenses: readonly Expense[], month: string) {
  const { start, end } = monthBounds(month);
  return expenses.filter(expense => expense.monthly
    ? expense.date <= end && (!expense.until || expense.until >= start)
    : expense.date >= start && expense.date <= end);
}

/** A sale whose cost was estimated from the quote or never informed: its profit is not reliable yet. */
export const costPending = (sale: Pick<Sale, 'estimated' | 'cost' | 'revenue'>) => Boolean(sale.estimated) || (sale.cost <= 0 && sale.revenue > 0);

/** The month in numbers: what was sold, what came in, what went out and what was left. */
export function monthClose(data: Pick<Data, 'sales' | 'orders' | 'expenses'>, month: string) {
  const { start, end } = monthBounds(month);
  const inMonth = (day: string) => day >= start && day <= end;
  const sales = data.sales.filter(sale => inMonth(sale.date));
  const revenue = sales.reduce((total, sale) => total + cents(sale.revenue), 0);
  const salesProfit = sales.reduce((total, sale) => total + cents(sale.revenue) - cents(sale.cost) - cents(sale.fees), 0);
  const tracked = new Map(data.orders.filter(order => order.payments).map(order => [order.id, order]));
  // Money in: payments registered on orders, plus sales whose payment is not tracked on an order.
  const payments = data.orders.reduce((total, order) =>
    total + (order.payments ?? []).filter(payment => inMonth(payment.date)).reduce((sum, payment) => sum + cents(payment.amount), 0), 0);
  const untracked = sales.filter(sale => !sale.orderId || !tracked.has(sale.orderId))
    .reduce((total, sale) => total + cents(sale.revenue), 0);
  const expenses = monthExpenses(data.expenses, month);
  const spent = expenses.reduce((total, expense) => total + cents(expense.amount), 0);
  const receivable = data.orders.reduce((total, order) => total + cents(orderPayment(order).balance), 0);
  return {
    sales: sales.length, revenue: revenue / 100, salesProfit: salesProfit / 100, pending: sales.filter(costPending).length,
    received: (payments + untracked) / 100, expenses, spent: spent / 100,
    profit: (salesProfit - spent) / 100, receivable: receivable / 100
  };
}

/** The last `count` months, newest first, as YYYY-MM. */
export function recentMonths(day: string, count = 12) {
  const [year, month] = day.split('-').map(Number);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - index, 1));
    return date.toISOString().slice(0, 7);
  });
}

const monthNames = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const monthName = (month: string) => `${monthNames[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;

/**
 * Filament that left the rolls in a month, by color: what production used (orders, sales and ready pieces)
 * and what was lost in failed prints, at the cost of each roll's last purchase.
 */
export function monthFilament(supplies: readonly Supply[], month: string) {
  const { start, end } = monthBounds(month);
  const rows = supplies.filter(supply => supply.filamentType).flatMap(supply => {
    let used = 0;
    let lost = 0;
    for (const record of supply.consumptions ?? []) {
      if (record.date < start || record.date > end) continue;
      if (record.failure) lost += record.quantity;
      else used += record.quantity;
    }
    used = Math.max(0, used);
    lost = Math.max(0, lost);
    if (!used && !lost) return [];
    const purchase = latestSupplyPurchase(supply);
    const perGram = purchase ? supplyPurchaseUnitCost(purchase) : 0;
    return [{ supply, used, lost, cost: Math.round((used + lost) * perGram * 100) / 100, lostCost: Math.round(lost * perGram * 100) / 100 }];
  }).sort((a, b) => b.used + b.lost - a.used - a.lost);
  const sum = (pick: (row: typeof rows[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
  return { rows, used: sum(row => row.used), lost: sum(row => row.lost),
    cost: Math.round(sum(row => row.cost) * 100) / 100, lostCost: Math.round(sum(row => row.lostCost) * 100) / 100 };
}
