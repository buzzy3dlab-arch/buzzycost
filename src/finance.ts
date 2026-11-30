import type { Sale } from './data';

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
