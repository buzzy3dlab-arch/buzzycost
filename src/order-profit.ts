import { FILAMENT_PRICE_PER_KG, makePricingInput } from './catalog';
import type { Data, Order, OrderProfitReview } from './data';
import { calculateProductionCosts, DEFAULT_MINIMUM_MARGIN, evaluateRevenue, hasPrintedWeight } from './pricing';

export function prepareOrderProfit(order: Order, data: Data) {
  const product = data.products.find(item => item.id === order.productId);
  const plan = order.productionPlan ?? (product?.inputs ? { units: product.units, inputs: product.inputs } : undefined);
  const inputs = order.profitReview?.inputs ?? plan?.inputs;
  const scale = !order.profitReview && plan ? order.units / plan.units : 1;
  const totalGrams = inputs && inputs.materials.reduce((sum, material) => sum + material.grams + material.purge, 0) * scale;
  const totalMinutes = inputs && Math.round(inputs.minutes * scale);
  const activePrinters = data.printers.filter(item => !item.archived);
  const printer = activePrinters.find(item => item.id === data.settings.defaultPrinterId) ?? activePrinters[0];

  return {
    inputs, scaled: scale !== 1,
    grams: totalGrams && totalGrams <= 1e12 ? totalGrams : undefined,
    /** Weight of each color for this quantity, purge included, with its roll. */
    materials: inputs?.materials.map(material => ({ grams: Number(((material.grams + material.purge) * scale).toFixed(4)), purge: 0,
      ...(material.supplyId ? { supplyId: material.supplyId } : {}) })),
    minutes: totalMinutes && totalMinutes <= 60_000_000_059 ? totalMinutes : undefined,
    printerId: inputs?.printerId ?? printer?.id ?? '',
    channelId: inputs?.channelId ?? (order.productId ? '' : 'direct'),
    filament: inputs?.filament ?? { type: 'pla' as const, pricePerKg: FILAMENT_PRICE_PER_KG }
  };
}

export function calculateOrderProfit(order: Pick<Order, 'total' | 'units'>, review: OrderProfitReview,
  minimumMargin = DEFAULT_MINIMUM_MARGIN) {
  const { inputs, printer, energy, rate } = review;
  if (!hasPrintedWeight(inputs.materials) || inputs.minutes <= 0) throw new Error('Informe peso e tempo maiores que zero.');
  const productionInput = makePricingInput(inputs, order.units, printer, energy, rate);
  const { cost } = calculateProductionCosts({ ...productionInput, waste: 0 });
  const sale = evaluateRevenue(order.total, cost, rate, minimumMargin);
  if ([cost, sale.fees, sale.profit].some(value => !Number.isFinite(value) || Math.abs(value) > 1e12)) {
    throw new Error('O resultado excede o limite de valores suportado.');
  }
  return { ...sale, cost };
}

export function savedOrderProfit(order: Order, minimumMargin?: number) {
  const review = order.profitReview;
  if (!review || review.units !== order.units) return null;
  try {
    return calculateOrderProfit(order, review, minimumMargin);
  } catch {
    return null;
  }
}
