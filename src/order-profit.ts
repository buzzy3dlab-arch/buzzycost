import { FILAMENT_PRICE_PER_KG, makePricingInput, scaleQuoteInputs } from './catalog';
import type { Data, Order, OrderProfitReview } from './data';
import { calculateProductionCosts, DEFAULT_MINIMUM_MARGIN, evaluateRevenue, hasPrintedWeight } from './pricing';

export function prepareOrderProfit(order: Order, data: Data) {
  const product = data.products.find(item => item.id === order.productId);
  const plan = order.productionPlan ?? (product?.inputs ? { units: product.units, inputs: product.inputs } : undefined);
  // A catalog lot of 70 sold as 28: every lot cost of the suggestion follows the quantity, not only weight and time.
  // A profit check done before the quantity changed is scaled the same way, so its weight and time match the new quantity.
  const review = order.profitReview;
  const base = review ? { units: review.units, inputs: review.inputs } : plan;
  const inputs = base && scaleQuoteInputs(base.inputs, base.units, order.units);
  const scaled = base !== undefined && base.units !== order.units;
  const totalGrams = inputs && inputs.materials.reduce((sum, material) => sum + material.grams + material.purge, 0);
  const totalMinutes = inputs?.minutes;
  const activePrinters = data.printers.filter(item => !item.archived);
  const printer = activePrinters.find(item => item.id === data.settings.defaultPrinterId) ?? activePrinters[0];

  return {
    inputs, scaled,
    grams: totalGrams && totalGrams <= 1e12 ? totalGrams : undefined,
    /** Weight of each color for this quantity, purge included, with its roll. */
    materials: inputs?.materials.map(material => ({ grams: Number((material.grams + material.purge).toFixed(4)), purge: 0,
      ...(material.supplyId ? { supplyId: material.supplyId } : {}),
      // A price typed in the quote (a sale price) stays as typed in the check.
      ...(material.manualPrice ? { manualPrice: true, ...(material.pricePerKg !== undefined ? { pricePerKg: material.pricePerKg } : {}) } : {}) })),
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
