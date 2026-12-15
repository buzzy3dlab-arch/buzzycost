import { defaultDirect, makePricingInput, withTax } from './catalog';
import type { Data, Product, QuoteInputs } from './data';
import { defaultNuvemshop, nuvemshopRate } from './nuvemshop';
import { calculateQuote, DEFAULT_MINIMUM_MARGIN, evaluateRevenue, evaluateSale, hasPrintedWeight, roundCommercialPrice } from './pricing';
import type { ProposalPricing } from './proposals';
import { withCurrentCosts } from './supplies';

export function quoteRate(inputs: QuoteInputs, data: Data) {
  const rate = channelRate(inputs, data);
  return rate && withTax(rate, data.settings.taxRate);
}

function channelRate(inputs: QuoteInputs, data: Data) {
  if (inputs.channelId === 'direct') return data.channels.find(item => item.id === 'direct') ?? defaultDirect;
  if (inputs.channelId === 'nuvemshop') {
    const shop = inputs.shop;
    if (!shop) return;
    const profile = shop.payment === 'external' ? { ...shop.profile, confirmed: shop.externalConfirmed } : shop.profile;
    return { id: 'nuvemshop', ...nuvemshopRate(profile, shop.payment, shop.additional, shop.fixed) };
  }
  return data.channels.find(item => `custom:${item.id}` === inputs.channelId);
}

function savedCatalogRate(product: Product, data: Data) {
  if (product.inputs) return quoteRate(product.inputs, data);
  const matching = data.channels.filter(channel => channel.name === product.channel);
  if (matching.length === 1) return withTax(matching[0], data.settings.taxRate);
  if (matching.length === 0 && product.channel === defaultDirect.name) return withTax(defaultDirect, data.settings.taxRate);
}

/**
 * Cost and fees of selling `units` pieces of a catalog lot for `revenue`: the cost is the lot's cost per piece,
 * the fees come from the piece's channel on this revenue (a fixed fee once), else in proportion to the saved lot.
 */
export function catalogSaleEstimate(product: Product, units: number, revenue: number, data: Data) {
  const cost = product.units > 0 ? Math.round(product.cost / product.units * units * 100) / 100 : 0;
  let rate: ReturnType<typeof savedCatalogRate>;
  try {
    rate = savedCatalogRate(product, data);
  } catch {
    rate = undefined;
  }
  const lotRevenue = product.price * product.units;
  const fees = rate ? evaluateRevenue(revenue, cost, rate, 0).fees
    : lotRevenue > 0 ? Math.round(product.fees / lotRevenue * revenue * 100) / 100 : 0;
  return { cost, fees };
}

export function catalogTaxPending(product: Product, data: Data) {
  try {
    return !savedCatalogRate(product, data)?.confirmed;
  } catch {
    return true;
  }
}

export function catalogProposalPricing(product: Product, data: Data, review?: ReturnType<typeof reviewCatalogPrice>): ProposalPricing {
  const minimumMargin = data.settings.minimumMargin ?? DEFAULT_MINIMUM_MARGIN;
  if (review?.kind === 'ready') return { cost: review.result.cost, rate: review.rate, minimumMargin, currentCosts: true };
  try {
    const rate = savedCatalogRate(product, data);
    if (rate) return { cost: product.cost, rate, minimumMargin };
  } catch {
    // A previous payment profile may no longer be available.
  }
  return { cost: product.cost, rate: { fee: 0, fixed: product.fees, confirmed: false }, minimumMargin, feesFromSavedQuote: true };
}

export function roundSavedCatalogPrice(product: Product, data: Data) {
  const price = roundCommercialPrice(product.price);
  if (price === product.price) return { kind: 'same' } as const;
  const blocked = { kind: 'blocked' } as const;
  if (product.inputs && !hasPrintedWeight(product.inputs.materials)) return blocked;

  try {
    const rate = savedCatalogRate(product, data);
    if (!rate) return blocked;
    const previous = evaluateSale(product.price, product.units, product.cost, rate, 0);
    // A changed or unavailable fee schedule requires an explicit requote.
    if (Math.abs(previous.fees - product.fees) > 1e-7) return blocked;
    const next = evaluateSale(price, product.units, product.cost, rate, 0);
    if (next.revenue > 1e12 || next.fees > 1e12 || next.profit < previous.profit - 1e-7) return blocked;
    return { kind: 'ready', product: { ...product, price, fees: next.fees } } as const;
  } catch {
    return blocked;
  }
}

function reviewPricing(product: Product, data: Data, inputs?: QuoteInputs) {
  if (!inputs) return { kind: 'blocked', reason: 'Informe peso e tempo em Recalcular.' } as const;
  if (!hasPrintedWeight(inputs.materials)) return { kind: 'blocked', reason: 'Informe o peso da peça em Recalcular.' } as const;
  if (inputs.minutes === 0) return { kind: 'blocked', reason: 'Informe o tempo de impressão em Recalcular.' } as const;
  const printer = data.printers.find(item => item.id === inputs.printerId);
  if (!printer) return { kind: 'blocked', reason: 'Selecione uma impressora em Recalcular.' } as const;

  try {
    if (inputs.channelId === 'nuvemshop' && !inputs.shop) return { kind: 'blocked', reason: 'Confira a forma de pagamento em Recalcular.' } as const;
    const rate = quoteRate(inputs, data);
    if (!rate) return { kind: 'blocked', reason: 'Selecione um canal em Recalcular.' } as const;

    const result = calculateQuote(makePricingInput(inputs, product.units, printer, data.settings.energy, rate),
      data.settings.minimumMargin);
    const savedSale = evaluateSale(product.price, product.units, result.cost, rate, result.minimumMargin);
    return { kind: 'ready', inputs, result, savedSale, rate, estimated: printer.estimated, taxPending: !rate.confirmed } as const;
  } catch (error) {
    return { kind: 'blocked', reason: error instanceof Error ? error.message : 'Confira os dados em Recalcular.' } as const;
  }
}

export function reviewCatalogPrice(product: Product, data: Data, useCurrentDefaults = false) {
  const saved = product.inputs;
  if (!saved) return reviewPricing(product, data);
  const profile = saved.shop?.customProfile ? saved.shop.profile : data.settings.nuvemshop ?? defaultNuvemshop;
  const shop = saved.shop && { ...saved.shop, profile,
    externalConfirmed: saved.shop.externalConfirmed && saved.shop.profile.plan === profile.plan };
  return reviewPricing(product, data, {
    ...withCurrentCosts(saved, data.supplies), shop,
    packaging: useCurrentDefaults ? data.settings.defaultPackaging ?? saved.packaging : saved.packaging,
    finishing: useCurrentDefaults ? data.settings.defaultFinishing ?? saved.finishing : saved.finishing
  });
}

export function reviewCatalogCostEdit(product: Product, data: Data, inputs: QuoteInputs) {
  return reviewPricing(product, data, inputs);
}

export function applyCatalogCostEdit(product: Product, review: ReturnType<typeof reviewCatalogCostEdit>, useSuggested: boolean) {
  if (review.kind !== 'ready' || (!useSuggested && review.savedSale.profit < -1e-9)) return null;
  return {
    ...product, inputs: review.inputs, cost: review.result.cost,
    price: useSuggested ? review.result.unitSale : product.price,
    fees: useSuggested ? review.result.fees : review.savedSale.fees,
    estimated: review.estimated, taxPending: review.taxPending
  };
}
