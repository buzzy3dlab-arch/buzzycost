import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, parseBackup } from '../src/backup.ts';
import { initial, parseData, type Product, type QuoteInputs } from '../src/data.ts';
import { FILAMENT_PRICE_PER_KG, quoteFilament, registerQuote } from '../src/catalog.ts';
import { applyCatalogCostEdit, catalogTaxPending, reviewCatalogCostEdit, reviewCatalogPrice, roundSavedCatalogPrice } from '../src/catalog-review.ts';
import { socialCaption } from '../src/catalog-publication.ts';
import { formatQuoteMessage } from '../src/format.ts';
import { isProductPhoto } from '../src/photos.ts';

const oldQuote: Product = { id: 'original', name: 'Suporte 3D', channel: 'Venda direta', units: 4, cost: 25, price: 15,
  fees: 4, estimated: true, taxPending: true, date: '2026-11-29' };
const savedInputs: QuoteInputs = {
  printerId: 'creality-hi', channelId: 'direct', minutes: 120, materials: [{ grams: 100, purge: 0 }],
  labor: 4, packaging: 1, finishing: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
};

test('arredonda o preço salvo com a taxa do pedido correspondente e preserva a cotação', () => {
  const data = initial();
  data.channels[0] = { ...data.channels[0], fee: 5, fixed: 2 };
  const product = { ...oldQuote, inputs: savedInputs, price: 92.04, units: 2, fees: 11.2 };
  const rounded = roundSavedCatalogPrice(product, data);
  assert.equal(rounded.kind, 'ready');
  assert.deepEqual(rounded.product, { ...product, price: 93, fees: 11.3 });
  assert.deepEqual(roundSavedCatalogPrice(rounded.product, data), { kind: 'same' });
  const legacy = { ...oldQuote, price: 2.2, fees: 0 };
  const legacyRounded = roundSavedCatalogPrice(legacy, initial());
  assert.equal(legacyRounded.kind, 'ready');
  assert.deepEqual(legacyRounded.product, { ...legacy, price: 2.5 });
  assert.equal(roundSavedCatalogPrice(product, initial()).kind, 'blocked');
  assert.equal(roundSavedCatalogPrice({ ...legacy, channel: 'Canal antigo' }, initial()).kind, 'blocked');
});

test('sinaliza taxa sem confirmação atual em cotação de canal antigo', () => {
  const data = initial();
  data.channels[0].confirmed = true;
  assert.equal(catalogTaxPending(oldQuote, data), false);
  assert.equal(catalogTaxPending({ ...oldQuote, channel: 'Canal antigo', taxPending: false }, data), true);
});

test('mantém o identificador e a descrição na atualização explícita e cria novas cotações com o mesmo nome', () => {
  const original = { ...oldQuote, description: 'Suporte para mesa' };
  const { id, ...originalFields } = original;
  const { product, products } = registerQuote([original], { ...originalFields, name: 'Suporte 3D', price: 20 }, 'novo', id);
  assert.equal(FILAMENT_PRICE_PER_KG, 130);
  assert.equal(products.length, 1);
  assert.equal(product.id, 'original');
  assert.equal(product.price, 20);
  assert.equal(product.description, original.description);
  const same = registerQuote(products, product, 'mesmo-nome');
  assert.equal(same.products.length, 2);
  assert.equal(same.product.id, 'mesmo-nome');
  const anotherLot = registerQuote(products, { ...product, units: 8 }, 'segundo');
  assert.equal(anotherLot.products.length, 2);
  assert.equal(anotherLot.product.id, 'segundo');
  const anotherChannel = registerQuote(products, { ...product, channel: 'Loja' }, 'terceiro');
  assert.equal(anotherChannel.products.length, 2);
  const stored = { ...oldQuote, inputs: savedInputs };
  const renamed = registerQuote([stored], { ...stored, channel: 'Venda direta no Pix' }, 'novo', stored.id);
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

test('edita insumos e outros custos mantendo o cadastro e o preço salvo por escolha', () => {
  const data = initial();
  data.channels[0] = { ...data.channels[0], fee: 10, fixed: 1, confirmed: true };
  const piece = { ...oldQuote, price: 14, inputs: savedInputs };
  const inputs: QuoteInputs = { ...savedInputs, extras: 8, supplies: [
    { supplyId: 'ring', name: 'Argola', quantity: 2, unitCost: 0.25, basis: 'piece' }
  ] };
  const review = reviewCatalogCostEdit(piece, data, inputs);
  assert.equal(review.kind, 'ready');
  const kept = applyCatalogCostEdit(piece, review, false);
  assert.ok(kept);
  assert.equal(kept.id, piece.id);
  assert.equal(kept.date, piece.date);
  assert.equal(kept.price, 14);
  assert.equal(kept.cost, 32.5);
  assert.equal(kept.fees, 6.6);
  assert.deepEqual(kept.inputs?.supplies, inputs.supplies);
  assert.equal(kept.inputs?.extras, 8);
  assert.equal(piece.inputs.extras, 0);
  const loss = reviewCatalogCostEdit(piece, data, { ...inputs, extras: 40 });
  assert.equal(applyCatalogCostEdit(piece, loss, false), null);
  const suggested = applyCatalogCostEdit(piece, loss, true);
  assert.ok(suggested);
  assert.equal(suggested.price, 47);
});

test('preserva o plano Nuvemshop gravado quando muda somente custos específicos da peça', () => {
  const data = initial();
  data.settings.nuvemshop = { plan: 'escala', days: 2, confirmed: true };
  const shop = { profile: { plan: 'essencial', days: 30, confirmed: true }, payment: 'card',
    additional: 0, fixed: 0, externalConfirmed: false, customProfile: false } as const;
  const inputs = { ...savedInputs, channelId: 'nuvemshop', shop };
  const piece = { ...oldQuote, inputs };
  const updated = reviewCatalogCostEdit(piece, data, { ...inputs, extras: 2 });
  assert.equal(updated.kind, 'ready');
  assert.deepEqual(updated.inputs.shop, shop);
  assert.equal(updated.rate.fee, 4.19);
});

test('recalcula a peça selecionada quando dois itens do catálogo têm o mesmo nome', () => {
  const selected = { ...oldQuote, name: 'Suporte de mesa', inputs: savedInputs };
  const other = { ...selected, id: 'outro', price: 22 };
  const updated = registerQuote([selected, other], { ...selected, price: 17 }, 'novo', selected.id);
  assert.equal(updated.product.id, selected.id);
  assert.equal(updated.products.length, 2);
  assert.equal(updated.products.find(item => item.id === other.id)?.price, 22);
  const otherLot = registerQuote(updated.products, { ...selected, units: 1 }, 'lote-novo', selected.id);
  assert.equal(otherLot.product.id, selected.id);
  assert.equal(otherLot.product.units, 1);
  assert.equal(otherLot.products.find(item => item.id === other.id)?.units, 4);
  assert.throws(() => registerQuote([other], selected, 'novo', selected.id), /saiu do catálogo/);
});

test('preserva a descrição no backup e reaproveita o texto na legenda', () => {
  const draft = { ...oldQuote, description: 'Base larga para apoiar o celular.' };
  const restored = parseData(JSON.parse(JSON.stringify({ ...initial(), products: [draft] }))).products[0];
  assert.equal(restored.description, draft.description);
  assert.ok(socialCaption(restored, false).includes(draft.description));
});

test('aplica PLA, PETG e o preço manual ao peso e à purga de todas as cores', () => {
  const data = initial();
  const inputs = { ...savedInputs, materials: [{ grams: 100, purge: 10 }, { grams: 30, purge: 10 }] };
  const quote = { ...oldQuote, inputs };
  const legacy = reviewCatalogPrice(quote, data);
  assert.equal(legacy.kind, 'ready');
  assert.equal(legacy.result.material, 19.5);

  for (const [type, manual, expected] of [
    ['pla', '', 19.5], ['petg', '', 15], ['other', '80.5', 12.075], ['other', '200', 30]
  ] as const) {
    const filament = quoteFilament(type, manual);
    const product = { ...quote, inputs: { ...inputs, filament } };
    const restored = parseData(JSON.parse(JSON.stringify({ ...data, products: [product] }))).products[0];
    assert.deepEqual(restored.inputs?.filament, filament);
    const review = reviewCatalogPrice(restored, data);
    assert.equal(review.kind, 'ready');
    assert.deepEqual(review.inputs.filament, filament);
    assert.ok(Math.abs(review.result.material - expected) < 1e-9);
    assert.ok(Math.abs(review.result.unitCost - (legacy.result.unitCost + (expected - 19.5) / quote.units)) < 1e-9);
  }
});

test('pede um valor válido em Outro, sem aplicar o preço de PLA por padrão', () => {
  for (const value of ['', '0', '-20', '7.123', 'Infinity']) {
    assert.throws(() => quoteFilament('other', value), /Informe um valor por kg/);
  }
  assert.deepEqual(quoteFilament('other', '0.01'), { type: 'other', pricePerKg: 0.01 });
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

test('preserva condições específicas da cotação Nuvemshop e os vínculos com cadastros arquivados', () => {
  const data = initial();
  data.printers[0].archived = true;
  data.channels.push({ id: 'old-shop', name: 'Loja antiga', fee: 5, fixed: 0, confirmed: true, archived: true });
  data.settings.nuvemshop = { plan: 'impulso', days: 14, confirmed: false };
  const shop = { profile: { plan: 'essencial', days: 2, confirmed: true }, payment: 'card', additional: 0,
    fixed: 0, externalConfirmed: false, customProfile: true } as const;
  const stored = parseData({ ...data, products: [
    { ...oldQuote, inputs: { ...savedInputs, channelId: 'nuvemshop', shop } },
    { ...oldQuote, id: 'archived', inputs: { ...savedInputs, channelId: 'custom:old-shop' } }
  ] });
  const custom = reviewCatalogPrice(stored.products[0], stored);
  assert.equal(custom.kind, 'ready');
  assert.equal(custom.inputs.shop?.profile.days, 2);
  assert.equal(reviewCatalogPrice(stored.products[1], stored).kind, 'ready');
});

test('pede correção do peso em cotações antigas, mesmo quando há purga', () => {
  const zeroWeight = { ...oldQuote, price: 15.04, inputs: { ...savedInputs, materials: [{ grams: 0, purge: 20 }] } };
  assert.deepEqual(reviewCatalogPrice(zeroWeight, initial()), {
    kind: 'blocked', reason: 'Informe o peso da peça em Recalcular.'
  });
  assert.equal(roundSavedCatalogPrice(zeroWeight, initial()).kind, 'blocked');
});

test('exporta e importa fotos vinculadas e aceita o formato antigo de backup', async () => {
  const data = { ...initial(), products: Array.from({ length: 15 }, (_, index) => ({ ...oldQuote, id: String(index) })) };
  const image = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const calls: string[][] = [];
  const backup = await createBackup(data, async ids => {
    calls.push(ids);
    return new Map([[ids[0], image]]);
  }, new AbortController().signal);

  assert.deepEqual(calls.flat(), data.products.map(product => product.id));
  assert.ok(calls.length > 1);
  assert.deepEqual(parseBackup(JSON.parse(JSON.stringify(backup))), { data, photos: { 0: image, 12: image } });
  assert.deepEqual(parseBackup(data), { data });
  assert.throws(() => parseBackup({ ...backup, photos: { unknown: image } }), /foto inválida/);
  assert.throws(() => parseBackup({ ...backup, photos: { 0: 'invalid' } }), /foto inválida/);
  assert.throws(() => parseBackup({ ...backup, version: 2 }), /Formato de backup inválido/);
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
