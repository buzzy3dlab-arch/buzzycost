import type { Printer, Product, QuoteInputs } from './data';
import type { PricingInput } from './pricing';

export const FILAMENT_PRICE_PER_KG = 130;
export const DEFAULT_MARGIN = 55;
export const defaultDirect = { id: 'direct', name: 'Venda direta', fee: 0, fixed: 0, confirmed: false };

export function makePricingInput(inputs: QuoteInputs, units: number, printer: Printer, energy: number,
  rate: Pick<PricingInput, 'fee' | 'fixed'>): PricingInput {
  return {
    ...inputs, units, hours: inputs.minutes / 60, printer, energy,
    materials: inputs.materials.map(material => ({ ...material, price: FILAMENT_PRICE_PER_KG })),
    fee: rate.fee, fixed: rate.fixed
  };
}

const identity = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

export function registerQuote(products: Product[], quote: Omit<Product, 'id'>, newId: string) {
  const name = identity(quote.name);
  const channel = identity(quote.channel);
  let previous: Product | undefined;
  for (let i = products.length - 1; i >= 0; i--) {
    const item = products[i];
    const sameChannelId = item.inputs?.channelId && item.inputs.channelId === quote.inputs?.channelId
      && item.inputs.shop?.payment === quote.inputs?.shop?.payment;
    if (item.units === quote.units && identity(item.name) === name && (sameChannelId || identity(item.channel) === channel)) {
      previous = item;
      break;
    }
  }
  const product = { ...quote, id: previous?.id ?? newId };
  return { product, products: [...products.filter(item => item.id !== product.id), product] };
}
