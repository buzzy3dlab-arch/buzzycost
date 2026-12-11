import type { Printer, Product, QuoteInputs } from './data';
import type { PricingInput } from './pricing';

export const FILAMENT_PRICE_PER_KG = 130;
export const filamentTypes = ['pla', 'petg', 'other'] as const;
export type FilamentType = typeof filamentTypes[number];

export const filamentNames: Record<FilamentType, string> = { pla: 'PLA', petg: 'PETG', other: 'Outro' };
export const filamentPresetPrices = { pla: FILAMENT_PRICE_PER_KG, petg: 100 };
export const MAX_FILAMENT_PRICE_PER_KG = 1e9;

export function quoteFilament(type: FilamentType, manualPrice: string) {
  if (type !== 'other') return { type, pricePerKg: filamentPresetPrices[type] };

  const pricePerKg = Number(manualPrice);
  if (!Number.isFinite(pricePerKg) || pricePerKg < 0.01 || pricePerKg > MAX_FILAMENT_PRICE_PER_KG ||
      pricePerKg !== Math.round(pricePerKg * 100) / 100) {
    throw new Error('Informe um valor por kg maior que zero, com até duas casas decimais.');
  }
  return { type, pricePerKg };
}

export const DEFAULT_MARGIN = 55;
export const defaultDirect = { id: 'direct', name: 'Venda direta', fee: 0, fixed: 0, confirmed: false };

export function makePricingInput(inputs: QuoteInputs, units: number, printer: Printer, energy: number,
  rate: Pick<PricingInput, 'fee' | 'fixed'>): PricingInput {
  return {
    ...inputs, units, hours: inputs.minutes / 60, printer, energy,
    labor: inputs.labor + laborCost(inputs.laborMinutes, inputs.laborRate),
    materials: inputs.materials.map(({ grams, purge, pricePerKg }) => ({ grams, purge,
      price: pricePerKg ?? inputs.filament?.pricePerKg ?? FILAMENT_PRICE_PER_KG })),
    fee: rate.fee, fixed: rate.fixed
  };
}

/**
 * The quote of a lot resized to another quantity of the same piece: weight, time, hand labor and other lot costs
 * follow the number of pieces. Per-piece costs (packaging, finishing, piece supplies) already follow `units`;
 * lot supplies (a bag per lot) are whole items, so a part of a lot still takes one.
 */
export function scaleQuoteInputs(inputs: QuoteInputs, fromUnits: number, toUnits: number): QuoteInputs {
  if (fromUnits <= 0 || fromUnits === toUnits) return inputs;
  const scale = toUnits / fromUnits;
  const cents = (value: number) => Math.round(value * scale * 100) / 100;
  return {
    ...inputs,
    minutes: Math.max(1, Math.round(inputs.minutes * scale)),
    materials: inputs.materials.map(material => ({ ...material, grams: Number((material.grams * scale).toFixed(4)),
      purge: Number((material.purge * scale).toFixed(4)) })),
    labor: cents(inputs.labor), extras: cents(inputs.extras),
    ...(inputs.laborMinutes ? { laborMinutes: Math.round(inputs.laborMinutes * scale) } : {}),
    ...(inputs.supplies ? { supplies: inputs.supplies.map(use => use.basis === 'piece' ? use
      : { ...use, quantity: Math.max(1, Math.ceil(use.quantity * scale - 1e-9)) }) } : {})
  };
}

/** Hand labor priced by the hour, rounded to cents. */
export function laborCost(minutes = 0, hourlyRate = 0) {
  return Math.round(minutes / 60 * hourlyRate * 100) / 100;
}

/** Taxes on revenue (Simples Nacional, ISS, ICMS…) behave like a percentage fee on each sale. */
export function withTax<T extends { fee: number }>(rate: T, taxRate = 0): T {
  return taxRate > 0 ? { ...rate, fee: rate.fee + taxRate, taxRate } : rate;
}

export function registerQuote(products: Product[], quote: Omit<Product, 'id'>, newId: string, updateId?: string) {
  const previous = updateId ? products.find(item => item.id === updateId) : undefined;
  if (updateId && !previous) throw new Error('Esta cotação saiu do catálogo. Salve como nova cotação.');
  const product = { description: previous?.description, ...quote, id: previous?.id ?? newId };
  return { product, products: [...products.filter(item => item.id !== product.id), product] };
}
