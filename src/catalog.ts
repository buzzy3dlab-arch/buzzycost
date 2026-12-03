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
    materials: inputs.materials.map(material => ({ ...material, price: inputs.filament?.pricePerKg ?? FILAMENT_PRICE_PER_KG })),
    fee: rate.fee, fixed: rate.fixed
  };
}

const identity = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

export function registerQuote(products: Product[], quote: Omit<Product, 'id'>, newId: string, preferredId?: string) {
  const name = identity(quote.name);
  const channel = identity(quote.channel);
  function matches(item: Product) {
    const sameChannelId = item.inputs?.channelId && item.inputs.channelId === quote.inputs?.channelId
      && item.inputs.shop?.payment === quote.inputs?.shop?.payment;
    return item.units === quote.units && identity(item.name) === name && (sameChannelId || identity(item.channel) === channel);
  }
  let previous = preferredId ? products.find(item => item.id === preferredId && matches(item)) : undefined;
  for (let i = products.length - 1; i >= 0 && !previous; i--) {
    if (matches(products[i])) previous = products[i];
  }
  const product = { ...quote, id: previous?.id ?? newId };
  return { product, products: [...products.filter(item => item.id !== product.id), product] };
}
