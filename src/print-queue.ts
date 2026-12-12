import type { Data, Order } from './data';
import { itemOrder, printUnits } from './orders';
import { addDays } from './proposals';

export const DEFAULT_PRINT_HOURS_PER_DAY = 16;

/** Printing minutes for the ordered quantity, from the profit review or the quote. */
export function orderPrintMinutes(order: Order, data: Data): number | null {
  if (order.items?.length) {
    const parts = order.items.map(item => orderPrintMinutes(itemOrder(order, item), data));
    return parts.every(part => part === null) ? null : parts.reduce<number>((total, part) => total + (part ?? 0), 0);
  }
  const printing = printUnits(order);
  if (!printing) return 0;
  if (order.profitReview && order.profitReview.units === order.units) {
    return Math.round(order.profitReview.inputs.minutes * printing / order.units);
  }
  const product = order.productId ? data.products.find(item => item.id === order.productId) : undefined;
  const plan = order.productionPlan ?? (product?.inputs ? { units: product.units, inputs: product.inputs } : undefined);
  if (!plan || plan.inputs.minutes <= 0) return null;
  return Math.round(plan.inputs.minutes * printing / plan.units);
}

/** Pieces of a multi-piece order whose printing time is unknown, so its forecast is only a lower bound. */
export function piecesWithoutTime(order: Order, data: Data) {
  return (order.items ?? []).flatMap((item, index) => orderPrintMinutes(itemOrder(order, item), data) === null ? [index] : []);
}

export type QueueEntry = { minutes: number | null; finishOn: string | null; late: boolean;
  /** Pieces still without time: the forecast leaves them out and has to be confirmed. */
  missing: number[] };

/**
 * Estimates when each open order finishes if the printers work through them by due date.
 * Orders in production count with all their time, as progress is not tracked; orders still in Arquivo count too.
 */
export function printQueue(data: Data, day: string) {
  const printers = Math.max(1, data.printers.filter(printer => !printer.archived).length);
  const dailyMinutes = printers * (data.settings.printHoursPerDay ?? DEFAULT_PRINT_HOURS_PER_DAY) * 60;
  const open = data.orders.filter(order => order.status === 'file' || order.status === 'queued' || order.status === 'printing')
    .sort((a, b) => (a.status === 'printing' ? 0 : 1) - (b.status === 'printing' ? 0 : 1) ||
      (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') || a.updatedAt.localeCompare(b.updatedAt));
  const entries = new Map<string, QueueEntry>();
  let total = 0;
  let unknown = 0;
  for (const order of open) {
    const minutes = orderPrintMinutes(order, data);
    if (minutes === null) {
      unknown++;
      entries.set(order.id, { minutes, finishOn: null, late: false, missing: [] });
      continue;
    }
    total += minutes;
    const finishOn = addDays(day, Math.max(0, Math.ceil(total / dailyMinutes) - 1));
    entries.set(order.id, { minutes, finishOn, late: Boolean(order.dueDate && finishOn > order.dueDate), missing: piecesWithoutTime(order, data) });
  }
  return {
    entries, totalMinutes: total, unknown, printers, dailyMinutes,
    /** Orders whose forecast leaves out a piece without time. */
    partial: [...entries.values()].filter(entry => entry.missing.length > 0).length,
    finishOn: total ? addDays(day, Math.ceil(total / dailyMinutes) - 1) : null,
    late: [...entries.values()].filter(entry => entry.late).length
  };
}
