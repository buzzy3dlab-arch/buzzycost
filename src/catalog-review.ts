import { defaultDirect, makePricingInput } from './catalog';
import type { Data, Product } from './data';
import { defaultNuvemshop, nuvemshopRate } from './nuvemshop';
import { calculate, evaluateSale } from './pricing';

export function reviewCatalogPrice(product: Product, data: Data, useCurrentDefaults = false) {
  const saved = product.inputs;
  if (!saved) return { kind: 'blocked', reason: 'Informe peso e tempo em Recalcular.' } as const;
  if (saved.minutes === 0) return { kind: 'blocked', reason: 'Informe o tempo de impressão em Recalcular.' } as const;

  const printer = data.printers.find(item => item.id === saved.printerId);
  if (!printer) return { kind: 'blocked', reason: 'Selecione uma impressora em Recalcular.' } as const;

  const profile = data.settings.nuvemshop ?? defaultNuvemshop;
  const shop = saved.shop && { ...saved.shop, profile,
    externalConfirmed: saved.shop.externalConfirmed && saved.shop.profile.plan === profile.plan };
  const inputs = {
    ...saved, shop,
    packaging: useCurrentDefaults ? data.settings.defaultPackaging ?? saved.packaging : saved.packaging,
    finishing: useCurrentDefaults ? data.settings.defaultFinishing ?? saved.finishing : saved.finishing
  };

  try {
    let rate = data.channels.find(item => `custom:${item.id}` === inputs.channelId);
    if (inputs.channelId === 'direct') rate = data.channels.find(item => item.id === 'direct') ?? defaultDirect;
    if (inputs.channelId === 'nuvemshop') {
      if (!shop) return { kind: 'blocked', reason: 'Confira a forma de pagamento em Recalcular.' } as const;
      const paymentProfile = shop.payment === 'external' ? { ...shop.profile, confirmed: shop.externalConfirmed } : shop.profile;
      rate = { id: 'nuvemshop', ...nuvemshopRate(paymentProfile, shop.payment, shop.additional, shop.fixed) };
    }
    if (!rate) return { kind: 'blocked', reason: 'Selecione um canal em Recalcular.' } as const;

    const result = calculate(makePricingInput(inputs, product.units, printer, data.settings.energy, rate),
      data.settings.minimumMargin);
    const savedSale = evaluateSale(product.price, product.units, result.cost, rate, result.minimumMargin);
    return { kind: 'ready', inputs, result, savedSale, estimated: printer.estimated, taxPending: !rate.confirmed } as const;
  } catch (error) {
    return { kind: 'blocked', reason: error instanceof Error ? error.message : 'Confira os dados em Recalcular.' } as const;
  }
}
