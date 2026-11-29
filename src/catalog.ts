import type { Product } from './data';

export const FILAMENT_PRICE_PER_KG = 130;
export const DEFAULT_MARGIN = 55;

const identity = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

export function registerQuote(products: Product[], quote: Omit<Product, 'id'>, newId: string) {
  const name = identity(quote.name);
  const channel = identity(quote.channel);
  let previous: Product | undefined;
  for (let i = products.length - 1; i >= 0; i--) {
    const item = products[i];
    if (item.units === quote.units && identity(item.name) === name && identity(item.channel) === channel) {
      previous = item;
      break;
    }
  }
  const product = { ...quote, id: previous?.id ?? newId };
  return { product, products: [...products.filter(item => item.id !== product.id), product] };
}
