import type { SupplyUsage } from './data';
import { maxSupplyQuantity, supplyBases, totalSupplyCost } from './supplies';

export const DEFAULT_MINIMUM_MARGIN = 40;

export type PricingInput = {
  units: number;
  hours: number;
  materials: { grams: number; purge: number; price: number }[];
  printer: { price: number; watts: number; life: number };
  energy: number;
  labor: number;
  packaging: number;
  finishing?: number;
  extras: number;
  supplies?: SupplyUsage[];
  waste: number;
  fee: number;
  fixed: number;
  target: number;
  mode: 'margin' | 'markup';
  discount: number;
};

export function hasPrintedWeight(materials: readonly { grams: number }[]) {
  return materials.some(({ grams }) => grams > 0);
}

export function quoteCopySafety({ profit, meetsMargin }: { profit: number; meetsMargin: boolean }) {
  if (profit < -1e-9) return 'loss';
  return meetsMargin ? 'eligible' : 'below-margin';
}

export type QuoteCopySafety = ReturnType<typeof quoteCopySafety>;

export function printingMinutes(hours: string, minutes: string) {
  const h = Number(hours);
  const m = Number(minutes);
  if (!Number.isInteger(h) || h < 0 || h > 1e9 ||
      !Number.isInteger(m) || m < 0 || m > 59) {
    throw new Error('Informe o tempo do lote. Use horas inteiras e de 0 a 59 minutos.');
  }
  const total = h * 60 + m;
  if (total === 0) throw new Error('Informe pelo menos 1 minuto de impressão no lote.');
  return total;
}

export function profitPerPrintHour(lotProfit: number, printHours: number) {
  return Number.isFinite(printHours) && printHours > 0 ? lotProfit / printHours : null;
}

export type PricingResult = ReturnType<typeof calculate>;

const round = (value: number) => Math.round(value * 100 + 1e-9) / 100;
const ceil = (value: number) => Math.ceil(value * 100 - 1e-9) / 100;

export function roundCommercialPrice(value: number) {
  const cents = Math.ceil(value * 100 - 1e-9);
  const step = cents < 1000 ? 50 : 100;
  return Math.max(0, Math.ceil(cents / step) * step) / 100;
}

const feesAt = (revenue: number, rate: number, fixed: number) => round(revenue * rate) + fixed;

export function evaluateRevenue(total: number, cost: number,
  channel: Pick<PricingInput, 'fee' | 'fixed'>, minimumMargin: number) {
  const revenue = round(total);
  const fees = feesAt(revenue, channel.fee / 100, channel.fixed);
  const profit = revenue - fees - cost;
  return {
    revenue, fees, profit,
    margin: revenue ? profit / revenue * 100 : 0,
    meetsMargin: revenue > 0 && profit + 1e-9 >= revenue * minimumMargin / 100
  };
}

export function evaluateSale(unitPrice: number, units: number, cost: number,
  channel: Pick<PricingInput, 'fee' | 'fixed'>, minimumMargin: number) {
  const result = evaluateRevenue(unitPrice * units, cost, channel, minimumMargin);
  return { ...result, unitProfit: result.profit / units };
}

type ProductionInput = Pick<PricingInput,
  'units' | 'hours' | 'materials' | 'printer' | 'energy' | 'labor' | 'packaging' | 'finishing' | 'extras' | 'waste' | 'supplies'>;

export function calculateProductionCosts(input: ProductionInput) {
  const { units, hours, materials, printer, energy, labor, packaging, finishing = 0, extras, waste, supplies = [] } = input;
  const numbers = [hours, printer.price, printer.watts, energy, labor, packaging, extras,
    finishing, waste, ...materials.flatMap(m => [m.grams, m.purge, m.price])];
  if (!Number.isSafeInteger(units) || units < 1 || !Number.isFinite(printer.life) || printer.life <= 0 ||
      numbers.some(value => !Number.isFinite(value) || value < 0) || waste > 100) {
    throw new Error('Confira os valores informados e os limites dos percentuais.');
  }
  if (supplies.some(item => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > maxSupplyQuantity ||
      !Number.isFinite(item.unitCost) || item.unitCost < 0 || !supplyBases.includes(item.basis))) {
    throw new Error('Informe uma quantidade válida para cada insumo.');
  }
  const material = materials.reduce((sum, m) => sum + (m.grams + m.purge) * m.price / 1000, 0);
  const electricity = hours * printer.watts / 1000 * energy;
  const depreciation = hours * printer.price / printer.life;
  const reserve = (material + electricity + depreciation) * waste / 100;
  const supplyCost = totalSupplyCost(supplies, units);
  const cost = material + electricity + depreciation + reserve + labor + (packaging + finishing) * units + extras + supplyCost;
  return { material, electricity, depreciation, reserve, supplyCost, cost, unitCost: cost / units };
}

export function calculate(input: PricingInput, minimumMargin = DEFAULT_MINIMUM_MARGIN, rounding: 'cents' | 'commercial' = 'cents') {
  const { units, fee, fixed, target, mode, discount } = input;
  if ([fee, fixed, target, discount, minimumMargin].some(value => !Number.isFinite(value) || value < 0) ||
      fee >= 100 || discount >= 100 || minimumMargin >= 100 || !['margin', 'markup'].includes(mode)) {
    throw new Error('Confira os valores informados e os limites dos percentuais.');
  }
  const production = calculateProductionCosts(input);
  const { cost } = production;
  const channelRate = fee / 100;
  const margin = mode === 'margin' ? target / 100 : 0;
  if (channelRate + margin >= 1) throw new Error('A soma da taxa e da margem deve ser menor que 100%.');
  const markup = mode === 'markup' ? target / 100 : 0;
  const minimum = (cost * (1 + markup) + fixed) / (1 - channelRate - margin);
  // Commercial rounding applies to the amount the customer actually pays.
  // Reverse the discount to retain the advertised rate at cent precision.
  const discountFactor = 1 - discount / 100;
  function pricesAt(minimumLot: number) {
    if (rounding === 'commercial') {
      const unitSale = roundCommercialPrice(minimumLot / units);
      return { unitSale, unitList: round(unitSale / discountFactor) };
    }
    const unitList = ceil(minimumLot / units / discountFactor);
    return { unitList, unitSale: ceil(unitList * discountFactor) };
  }
  let { unitList, unitSale } = pricesAt(minimum);
  let revenue = round(unitSale * units);
  let fees = feesAt(revenue, channelRate, fixed);
  const goal = mode === 'margin' ? revenue * margin : cost * markup;
  if (revenue - fees - cost + 1e-9 < goal) {
    // A percentage fee rounded to cents can exceed its exact value by half a cent.
    const feeRoundingReserve = 0.005 / (1 - channelRate - margin);
    ({ unitList, unitSale } = pricesAt(minimum + feeRoundingReserve));
    revenue = round(unitSale * units);
    fees = feesAt(revenue, channelRate, fixed);
  }
  const profit = revenue - fees - cost;
  const result = { ...production,
    unitList, unitSale, list: round(unitList * units), revenue, fees, profit,
    margin: revenue ? profit / revenue * 100 : 0, markup: cost ? profit / cost * 100 : 0 };
  if (Object.values(result).some(value => !Number.isFinite(value) || Math.abs(value) > 1e12)) {
    throw new Error('O resultado excede o limite de valores suportado.');
  }
  // Net receipts after the rounded fee are monotonic for increasing cent prices.
  let low = 0;
  let high = Math.round(unitSale * 100);
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const receipts = round(mid / 100 * units);
    if (receipts - feesAt(receipts, channelRate, fixed) + 1e-9 >= cost) high = mid;
    else low = mid + 1;
  }

  const floorMargin = minimumMargin / 100;
  const floorFactor = 1 - channelRate - floorMargin;
  let negotiationUnit: number | null = null;
  if (floorFactor > 0 && revenue > 0 && profit + 1e-9 >= revenue * minimumMargin / 100) {
    // Above this bound, even a fee rounded up by half a cent preserves the margin.
    const feeRounding = channelRate ? 0.005 : 0;
    const guaranteedCents = Math.max(1, Math.round(ceil((cost + fixed + feeRounding) / floorFactor / units) * 100));
    const idealCents = Math.round(unitSale * 100);
    if (guaranteedCents <= idealCents + 32) {
      const earliestCents = Math.round(ceil(Math.max(0, cost + fixed - feeRounding) / floorFactor / units) * 100);
      const scanLimit = Math.max(1, earliestCents, guaranteedCents - 32);
      let floorCents = guaranteedCents;
      // A fee rounding up can drop the margin at the next cent. Search down until the first gap.
      for (let candidate = guaranteedCents - 1; candidate >= scanLimit; candidate--) {
        if (!evaluateSale(candidate / 100, units, cost, input, minimumMargin).meetsMargin) break;
        floorCents = candidate;
      }
      if (floorCents <= idealCents) negotiationUnit = rounding === 'commercial'
        ? roundCommercialPrice(floorCents / 100) : floorCents / 100;
    }
  }
  return { ...result, breakEvenUnit: low / 100, unitProfit: profit / units, negotiationUnit, minimumMargin };
}

export function calculateQuote(input: PricingInput, minimumMargin?: number) {
  return calculate(input, minimumMargin, 'commercial');
}
