import { scaleQuoteInputs } from './catalog';
import { quoteRate } from './catalog-review';
import type { Data, Order, Sale } from './data';
import { addCustomerNames } from './customers';
import { calculateOrderProfit, savedOrderProfit } from './order-profit';
import { evaluateRevenue } from './pricing';
import { itemOrder } from './orders';
import { failureNeeds, orderConsumption, orderFailures, orderStockNeeds, productNeeds, saleSupplyNeeds } from './supplies';

const consumingStages = new Set<Order['status']>(['printing', 'ready', 'delivered']);
const cents = (value: number) => Math.round(value * 100) / 100;
/** What decides the filament and supplies an order takes: payments, dates and notes leave its stock alone. */
const productionKey = ({ units, readyUnits, items, productionPlan, productId, profitReview }: Order) => JSON.stringify([
  units, readyUnits, productionPlan, productId, profitReview,
  items?.map(item => [item.units, item.readyUnits, item.productId, item.productionPlan, item.profitReview])]);

/**
 * Cost and fees of a delivered order: the saved profit review first, then the quote, then the catalog price.
 * The filament lost in failed prints adds to the cost.
 */
export function estimateOrderSale(order: Order, data: Data): { cost: number; fees: number; estimated: boolean } {
  const { rate: _rate, ...estimate } = estimatePieces(order, data);
  const lost = orderFailures(order).cost;
  return lost ? { ...estimate, cost: estimate.cost + lost } : estimate;
}

type Estimate = { cost: number; fees: number; estimated: boolean; rate?: { fee: number; fixed: number } };

/**
 * Pieces sold together pay the channel once: their costs add up and the fees of the first piece's channel
 * apply to the whole total, so a fixed fee is charged once per order, as in the proposal.
 */
function estimatePieces(order: Order, data: Data): Estimate {
  if (order.items?.length) {
    const parts = order.items.map(item => estimatePieces(itemOrder(order, item), data));
    const cost = parts.reduce((total, part) => total + part.cost, 0);
    const rate = parts.find(part => part.rate)?.rate;
    const fees = rate ? evaluateRevenue(order.total, cost, rate, 0).fees : parts.reduce((total, part) => total + part.fees, 0);
    return { cost, fees, estimated: parts.some(part => part.estimated), ...(rate ? { rate } : {}) };
  }
  const saved = savedOrderProfit(order, data.settings.minimumMargin);
  if (saved) return { cost: saved.cost, fees: saved.fees, estimated: false, rate: order.profitReview!.rate };

  const product = order.productId ? data.products.find(item => item.id === order.productId) : undefined;
  const plan = order.productionPlan ?? (product?.inputs ? { units: product.units, inputs: product.inputs } : undefined);
  const printer = plan && data.printers.find(item => item.id === plan.inputs.printerId);
  try {
    const rate = plan && quoteRate(plan.inputs, data);
    if (plan && printer && rate) {
      const result = calculateOrderProfit(order, {
        units: order.units, printer, energy: data.settings.energy,
        rate: { name: rate.name, fee: rate.fee, fixed: rate.fixed, confirmed: rate.confirmed },
        inputs: scaleQuoteInputs(plan.inputs, plan.units, order.units)
      }, data.settings.minimumMargin);
      return { cost: result.cost, fees: result.fees, estimated: true, rate };
    }
  } catch {
    // Fall back to the catalog price below.
  }
  if (product && product.units > 0) {
    const lotRevenue = product.price * product.units;
    return {
      cost: product.cost / product.units * order.units,
      fees: lotRevenue > 0 ? product.fees / lotRevenue * order.total : 0,
      estimated: true
    };
  }
  return { cost: 0, fees: 0, estimated: true };
}

/**
 * Keeps the records that depend on orders consistent after a change:
 * a delivered order becomes a sale, production consumes supplies and new customer names join the registry.
 * Only orders that changed in this save are processed, so older records are never rewritten.
 */
export function syncOrders(previous: Data, next: Data, day: string, newId: () => string = () => crypto.randomUUID()) {
  const before = new Map(previous.orders.map(order => [order.id, order]));
  const notes = new Set<string>();
  let sales = next.sales;
  let supplies = next.supplies;

  for (const order of next.orders) {
    const old = before.get(order.id);
    if (old && (old === order || JSON.stringify(old) === JSON.stringify(order))) continue;

    const existing = sales.find(sale => sale.orderId === order.id);
    if (order.status === 'delivered') {
      if (existing || old?.status !== 'delivered') {
        const estimate = estimateOrderSale(order, next);
        const sale: Sale = {
          id: existing?.id ?? newId(), orderId: order.id, name: order.name, units: order.units,
          revenue: order.total, cost: cents(estimate.cost), fees: cents(estimate.fees), date: existing?.date ?? day,
          ...(estimate.estimated ? { estimated: true } : {})
        };
        sales = existing ? sales.map(item => item.id === existing.id ? sale : item) : [...sales, sale];
        if (!existing) notes.add('Venda registrada em Vendas.');
      }
    } else if (existing && old?.status === 'delivered') {
      sales = sales.filter(item => item.id !== existing.id);
      notes.add('A venda da encomenda saiu de Vendas.');
    }

    // Filament lost in failed prints stays out of stock whatever the stage; removing the failure returns it.
    const lost = failureNeeds(order);
    if (lost.size || failureNeeds(old ?? {}).size) {
      supplies = supplies.map(supply => {
        const delta = (lost.get(supply.id) ?? 0) - orderConsumption(supply, order.id, true);
        if (delta === 0) return supply;
        notes.add('Estoque de insumos atualizado.');
        return { ...supply, consumptions: [...(supply.consumptions ?? []), {
          id: newId(), date: day, orderId: order.id, failure: true, quantity: delta, note: `Falha · ${order.name}`
        }] };
      });
    }

    const tracked = supplies.some(supply => supply.consumptions?.some(record => record.orderId === order.id && !record.failure));
    const stageChanged = (old ? consumingStages.has(old.status) : false) !== consumingStages.has(order.status);
    const rollChanged = old !== undefined && old.filamentId !== order.filamentId && consumingStages.has(order.status);
    // Only a change in what is produced moves stock, so a roll archived since printing keeps what it gave.
    // An order made only of ready pieces took nothing; printing more of it later takes what the new pieces use.
    const planChanged = old !== undefined && productionKey(old) !== productionKey(order) && (tracked || consumingStages.has(order.status));
    if (!stageChanged && !rollChanged && !planChanged) continue;
    const needs = consumingStages.has(order.status) ? orderStockNeeds(order, next.supplies) : new Map<string, number>();
    supplies = supplies.map(supply => {
      const delta = (needs.get(supply.id) ?? 0) - orderConsumption(supply, order.id);
      if (delta === 0) return supply;
      notes.add('Estoque de insumos atualizado.');
      return { ...supply, consumptions: [...(supply.consumptions ?? []), {
        id: newId(), date: day, orderId: order.id, quantity: delta, note: order.name
      }] };
    });
  }

  // A deleted order gives back the filament and supplies it took and leaves Vendas. Filament lost in failed prints stays lost.
  const kept = new Set(next.orders.map(order => order.id));
  for (const order of previous.orders) {
    if (kept.has(order.id)) continue;
    const sale = sales.find(item => item.orderId === order.id);
    if (sale) {
      sales = sales.filter(item => item.id !== sale.id);
      notes.add('A venda da encomenda saiu de Vendas.');
    }
    supplies = supplies.map(supply => {
      const taken = orderConsumption(supply, order.id);
      if (taken === 0) return supply;
      notes.add('O filamento e os insumos voltaram ao estoque.');
      return { ...supply, consumptions: [...(supply.consumptions ?? []), {
        id: newId(), date: day, orderId: order.id, quantity: -taken, note: `Encomenda excluída · ${order.name}`
      }] };
    });
  }

  // Manual sales of catalog pieces take their supplies out of stock; deleting the sale returns them.
  const soldBefore = new Set(previous.sales.map(sale => sale.id));
  const soldNow = new Set(next.sales.map(sale => sale.id));
  type Change = { saleId?: string; runId?: string; note: string; quantity: number };
  const changes = new Map<string, Change[]>();
  const change = (supplyId: string, record: Change) =>
    changes.set(supplyId, [...(changes.get(supplyId) ?? []), record]);
  for (const sale of next.sales) {
    if (soldBefore.has(sale.id)) continue;
    for (const [supplyId, quantity] of saleSupplyNeeds(sale, next.products, next.supplies)) {
      change(supplyId, { saleId: sale.id, note: `Venda · ${sale.name}`, quantity });
    }
  }
  for (const sale of previous.sales) {
    if (soldNow.has(sale.id)) continue;
    for (const supply of supplies) {
      const taken = (supply.consumptions ?? []).reduce((total, record) => record.saleId === sale.id ? total + record.quantity : total, 0);
      if (taken) change(supply.id, { saleId: sale.id, note: `Venda excluída · ${sale.name}`, quantity: -taken });
    }
  }
  // Pieces printed for the ready stock take their supplies when registered; deleting the run returns them.
  const ranBefore = new Set((previous.stockRuns ?? []).map(run => run.id));
  const ranNow = new Set((next.stockRuns ?? []).map(run => run.id));
  for (const run of next.stockRuns ?? []) {
    if (ranBefore.has(run.id)) continue;
    for (const [supplyId, quantity] of productNeeds(run.productId, run.units, next.products, next.supplies, run.filamentId)) {
      change(supplyId, { runId: run.id, note: `Peças prontas · ${run.name}`, quantity });
    }
  }
  for (const run of previous.stockRuns ?? []) {
    if (ranNow.has(run.id)) continue;
    for (const supply of supplies) {
      const taken = (supply.consumptions ?? []).reduce((total, record) => record.runId === run.id ? total + record.quantity : total, 0);
      if (taken) change(supply.id, { runId: run.id, note: `Produção excluída · ${run.name}`, quantity: -taken });
    }
  }
  if (changes.size) {
    supplies = supplies.map(supply => {
      const records = changes.get(supply.id);
      if (!records) return supply;
      notes.add('Estoque de insumos atualizado.');
      return { ...supply, consumptions: [...(supply.consumptions ?? []),
        ...records.map(record => ({ id: newId(), date: day, ...record }))] };
    });
  }

  const names = [
    ...next.orders.filter(order => {
      const old = before.get(order.id);
      return order.customer && old?.customer !== order.customer;
    }).map(order => order.customer!),
    ...next.proposals.filter(proposal => !previous.proposals.some(item => item.id === proposal.id && item.customer === proposal.customer))
      .map(proposal => proposal.customer)
  ];
  const customers = addCustomerNames(next.customers, names, newId);
  if (customers !== next.customers) notes.add('Cliente adicionado em Clientes.');

  if (sales === next.sales && supplies === next.supplies && customers === next.customers) return { data: next, notes: [] };
  return { data: { ...next, sales, supplies, customers }, notes: [...notes] };
}
