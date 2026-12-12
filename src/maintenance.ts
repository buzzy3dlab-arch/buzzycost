import type { Data, MaintenanceTask, Printer } from './data';
import { itemOrder, orderItems } from './orders';
import { orderPrintMinutes } from './print-queue';

const printedStages = new Set(['printing', 'ready', 'delivered']);

/** Common care tasks to start from, in printing hours. */
export const maintenanceSuggestions = [
  { name: 'Limpar e lubrificar eixos', everyHours: 100 },
  { name: 'Nivelar e limpar a mesa', everyHours: 50 },
  { name: 'Trocar o bico', everyHours: 300 },
  { name: 'Conferir correias e parafusos', everyHours: 200 }
];

/** Hours a printer has worked: the hours informed before plus the prints of orders (failed ones included) and manual catalog sales. */
export function printedHours(data: Pick<Data, 'orders' | 'sales' | 'products' | 'printers'> & Partial<Pick<Data, 'stockRuns'>>, printer: Printer) {
  let minutes = 0;
  for (const order of data.orders) {
    for (const failure of order.failures ?? []) if (failure.printerId === printer.id) minutes += failure.minutes ?? 0;
    if (!printedStages.has(order.status)) continue;
    for (const item of orderItems(order)) {
      const piece = itemOrder(order, item);
      const plan = piece.profitReview && piece.profitReview.units === piece.units ? piece.profitReview : piece.productionPlan;
      if (plan?.inputs.printerId !== printer.id) continue;
      minutes += orderPrintMinutes(piece, data as Data) ?? 0;
    }
  }
  const productMinutes = (productId: string, units: number) => {
    const product = data.products.find(item => item.id === productId);
    if (!product?.inputs || product.inputs.printerId !== printer.id || product.units <= 0) return 0;
    return product.inputs.minutes * units / product.units;
  };
  for (const sale of data.sales) {
    if (sale.orderId || !sale.productId) continue;
    minutes += productMinutes(sale.productId, sale.units - (sale.readyUnits ?? 0));
  }
  for (const run of data.stockRuns ?? []) minutes += productMinutes(run.productId, run.units);
  return Math.round(((printer.hourOffset ?? 0) + minutes / 60) * 10) / 10;
}

export function maintenanceStatus(task: MaintenanceTask, hours: number) {
  const since = Math.max(0, Math.round((hours - task.doneAtHours) * 10) / 10);
  return { since, due: since >= task.everyHours, soon: since >= task.everyHours * 0.9, left: Math.max(0, task.everyHours - since) };
}

/** Tasks that reached their interval, for the attention list. */
export function dueMaintenance(data: Data) {
  return data.printers.filter(printer => !printer.archived && printer.maintenance?.length).flatMap(printer => {
    const hours = printedHours(data, printer);
    return (printer.maintenance ?? []).map(task => ({ printer, task, ...maintenanceStatus(task, hours) }))
      .filter(entry => entry.due);
  });
}
