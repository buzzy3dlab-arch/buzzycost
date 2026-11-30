import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, parseData, type Product, type QuoteInputs } from '../src/data.ts';
import { FILAMENT_PRICE_PER_KG, registerQuote } from '../src/catalog.ts';
import { reviewCatalogPrice } from '../src/catalog-review.ts';
import { formatQuoteMessage } from '../src/format.ts';
import { isProductPhoto } from '../src/photos.ts';

const oldQuote: Product = { id: 'original', name: 'Suporte 3D', channel: 'Venda direta', units: 4, cost: 25, price: 15,
  fees: 4, estimated: true, taxPending: true, date: '2026-11-29' };
const savedInputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 100, purge: 0 }],
  labor: 4, packaging: 1, finishing: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
};

test('mantém o identificador da foto ao recalcular e conserva canais e lotes distintos', () => {
  const { product, products } = registerQuote([oldQuote], { ...oldQuote, name: 'suporte  3d', price: 20 }, 'novo');
  assert.equal(FILAMENT_PRICE_PER_KG, 130);
  assert.equal(products.length, 1);
  assert.equal(product.id, 'original');
  assert.equal(product.price, 20);
  const anotherLot = registerQuote(products, { ...product, units: 8 }, 'segundo');
  assert.equal(anotherLot.products.length, 2);
  assert.equal(anotherLot.product.id, 'segundo');
  const anotherChannel = registerQuote(products, { ...product, channel: 'Loja' }, 'terceiro');
  assert.equal(anotherChannel.products.length, 2);
  const stored = { ...oldQuote, inputs: savedInputs };
  const renamed = registerQuote([stored], { ...stored, channel: 'Venda direta no Pix' }, 'novo');
  assert.equal(renamed.product.id, stored.id);
});

test('revisa a margem no preço salvo com energia e taxas atuais, sem alterar a cotação', () => {
  const data = initial();
  data.settings.energy = 2;
  data.settings.defaultPackaging = 2.5;
  data.settings.defaultFinishing = 0.5;
  data.channels[0] = { ...data.channels[0], fee: 10, fixed: 1, confirmed: true };
  const stored = { ...oldQuote, price: 10, inputs: savedInputs };
  const revision = reviewCatalogPrice(stored, data);
  assert.equal(revision.kind, 'ready');
  assert.equal(revision.result.cost.toFixed(2), '22.80');
  assert.equal(revision.result.unitSale, 17);
  assert.equal(revision.savedSale.margin.toFixed(2), '30.50');
  assert.equal(revision.savedSale.meetsMargin, false);
  assert.equal(revision.taxPending, false);
  const missingTime = { ...stored, inputs: { ...savedInputs, minutes: 0 } };
  assert.deepEqual(reviewCatalogPrice(missingTime, data), {
    kind: 'blocked', reason: 'Informe o tempo de impressão em Recalcular.'
  });
  const withDefaults = reviewCatalogPrice(stored, data, true);
  assert.equal(withDefaults.kind, 'ready');
  assert.equal(withDefaults.result.cost.toFixed(2), '30.80');
  assert.equal(withDefaults.inputs.packaging, 2.5);
  assert.equal(stored.inputs.packaging, 1);
});

test('revê uma cotação Nuvemshop com o plano e o prazo atuais e mantém a forma de pagamento', () => {
  const data = initial();
  data.settings.nuvemshop = { plan: 'impulso', days: 14, confirmed: false };
  const shop = { profile: { plan: 'essencial', days: 30, confirmed: true }, payment: 'card', additional: 1, fixed: 0,
    externalConfirmed: false } as const;
  const stored = { ...oldQuote, price: 10, inputs: { ...savedInputs, channelId: 'nuvemshop', shop } };
  const revision = reviewCatalogPrice(stored, data);
  assert.equal(revision.kind, 'ready');
  assert.deepEqual(revision.inputs.shop?.profile, data.settings.nuvemshop);
  assert.equal(revision.inputs.shop?.payment, 'card');
  assert.equal(revision.savedSale.fees.toFixed(2), '2.43');
  assert.equal(revision.taxPending, true);
  assert.equal(reviewCatalogPrice(oldQuote, data).kind, 'blocked');
  assert.equal(reviewCatalogPrice(stored, { ...data, printers: [] }).kind, 'blocked');
});

test('formata o orçamento do cliente com quantidade, valor final por peça e total', () => {
  assert.equal(formatQuoteMessage('Suporte\n3D', 4, 12.35).replaceAll('\u00a0', ' '),
    'Orçamento Buzzy 3D Lab\nPeça: Suporte 3D\nQuantidade: 4 unidades\nValor por peça: R$ 12,35\nTotal: R$ 49,40');
  assert.match(formatQuoteMessage('Peça', 1, 9.90), /Quantidade: 1 unidade\n/);
});

test('preserva os dados para recalcular e aceita cotações salvas sem esses dados', () => {
  const inputs: Product['inputs'] = {
    printerId: 'creality', channelId: 'nuvemshop', minutes: 95,
    materials: [{ grams: 100, purge: 0 }, { grams: 30, purge: 5 }],
    labor: 0, packaging: 1, extras: 0, waste: 10, mode: 'margin', target: 55, discount: 5,
    shop: { profile: { plan: 'essencial', days: 2, confirmed: true }, payment: 'card', additional: 1.2,
      fixed: 0, externalConfirmed: false }
  };
  const products = [oldQuote, { ...oldQuote, id: 'nuvem', channel: 'Nuvemshop · Cartão', inputs }];
  const restored = parseData(JSON.parse(JSON.stringify({ ...initial(), products })));
  assert.equal(restored.products[0].inputs, undefined);
  assert.deepEqual(restored.products[1].inputs, inputs);
});

test('atualiza o padrão antigo uma vez e respeita margens superiores ou ajustadas depois', () => {
  const legacy = initial();
  legacy.settings = { energy: 1, target: 50, profile: 'Pessoa física' };
  assert.equal(parseData(legacy).settings.target, 55);
  assert.equal(parseData({ ...legacy, settings: { ...legacy.settings, target: 70 } }).settings.target, 70);
  const setByOwner = { ...initial(), settings: { ...initial().settings, target: 48 } };
  assert.equal(parseData(setByOwner).settings.target, 48);
});

test('limita os dados da foto ao JPEG comprimido', () => {
  assert.equal(isProductPhoto('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isProductPhoto('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isProductPhoto('data:image/jpeg;base64,' + 'A'.repeat(200_000)), false);
});
