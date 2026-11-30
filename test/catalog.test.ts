import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, parseData, type Product } from '../src/data.ts';
import { FILAMENT_PRICE_PER_KG, registerQuote } from '../src/catalog.ts';
import { isProductPhoto } from '../src/photos.ts';

const oldQuote: Product = { id: 'original', name: 'Suporte 3D', channel: 'Venda direta', units: 4, cost: 25, price: 15,
  fees: 4, estimated: true, taxPending: true, date: '2026-11-29' };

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
