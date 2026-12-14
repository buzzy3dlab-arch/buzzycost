// Calculadora: valor do filamento digitado para a cotação (promoção), sem mexer no cadastro do rolo.
import assert from 'node:assert/strict';
import test from 'node:test';
import { colorFields, colorInputs } from '../src/components/filament-colors.tsx';
import { makePricingInput } from '../src/catalog.ts';
import { initial, parseData, type Supply } from '../src/data.ts';
import { calculateProductionCosts } from '../src/pricing.ts';
import { filamentPriceRises, withCurrentRollPrices } from '../src/supplies.ts';

const roll = (id: string, name: string, total: number): Supply =>
  ({ id, name, filamentType: 'pla', purchases: [{ id: `c-${id}`, date: '2026-12-01', quantity: 1000, total }] });
const preto = roll('preto', 'PLA Preto', 130);
const branco = roll('branco', 'PLA Branco', 120);
const rolls = [preto, branco];

test('sem digitar, o valor vem do rolo; digitado, vale o valor da promoção', () => {
  const fields = { 'grams-0': '100', 'purge-0': '0', 'roll-0': 'preto' };
  assert.deepEqual(colorInputs(['0'], fields, rolls, 'pla').filament, { type: 'pla', pricePerKg: 130 });
  const promo = colorInputs(['0'], { ...fields, manualPrice: '1', 'price-0': '89.9' }, rolls, 'pla');
  assert.deepEqual(promo.filament, { type: 'pla', pricePerKg: 89.9 });
  assert.equal(promo.materials[0].supplyId, 'preto');
  assert.equal(promo.materials[0].manualPrice, true);
  // O custo do material usa o valor digitado: 100 g a R$ 89,90/kg.
  const printer = initial().printers[0];
  const inputs = { ...promo, printerId: printer.id, channelId: 'direct', minutes: 60, labor: 0, packaging: 0, extras: 0, waste: 0,
    mode: 'margin' as const, target: 50, discount: 0 };
  assert.equal(calculateProductionCosts(makePricingInput(inputs, 1, printer, 1, { fee: 0, fixed: 0 })).material, 8.99);
});

test('cada cor com rolo próprio tem o seu valor; cor sem rolo usa o da cor 1', () => {
  const fields = { manualPrice: '1', 'grams-0': '80', 'roll-0': 'preto', 'price-0': '100', 'grams-1': '20', 'roll-1': 'branco', 'price-1': '70',
    'grams-2': '5' };
  const { filament, materials } = colorInputs(['0', '1', '2'], fields, rolls, 'pla');
  assert.equal(filament?.pricePerKg, 100);
  assert.deepEqual(materials.map(item => [item.pricePerKg, item.manualPrice]), [[undefined, true], [70, true], [undefined, undefined]]);
  // Volta igual ao reabrir a cotação.
  const back = colorFields(materials, ['0', '1', '2'], filament);
  assert.equal(back.manualPrice, '1');
  assert.equal(back['price-0'], '100');
  assert.equal(back['price-1'], '70');
  assert.equal(back['price-2'], undefined);
  // Valor inválido não passa.
  assert.throws(() => colorInputs(['0'], { manualPrice: '1', 'grams-0': '10', 'roll-0': 'preto', 'price-0': '' }, rolls, 'pla'), /valor pago/);
  assert.throws(() => colorInputs(['0'], { manualPrice: '1', 'grams-0': '10', 'roll-0': 'preto', 'price-0': '0' }, rolls, 'pla'), /valor pago/);
});

test('o catálogo respeita o valor digitado: sem aviso de filamento mais caro e sem trocar pelo preço do rolo', () => {
  const fields = { manualPrice: '1', 'grams-0': '100', 'roll-0': 'preto', 'price-0': '90' };
  const quote = colorInputs(['0'], fields, rolls, 'pla');
  const inputs = { ...quote, printerId: 'creality-hi', channelId: 'direct', minutes: 60, labor: 0, packaging: 0, extras: 0, waste: 0,
    mode: 'margin' as const, target: 50, discount: 0 };
  assert.deepEqual(filamentPriceRises({ inputs }, rolls), []);
  assert.equal(withCurrentRollPrices(inputs, rolls).filament?.pricePerKg, 90);
  // Sem digitar, o aviso aparece quando o rolo fica mais caro.
  const plain = { ...inputs, filament: { type: 'pla' as const, pricePerKg: 90 }, materials: [{ grams: 100, purge: 0, supplyId: 'preto' }] };
  assert.equal(filamentPriceRises({ inputs: plain }, rolls).length, 1);
  assert.equal(withCurrentRollPrices(plain, rolls).filament?.pricePerKg, 130);
  // O documento salvo continua válido.
  assert.doesNotThrow(() => parseData({ ...initial(), supplies: rolls, products: [{ id: 'p', name: 'Peça', channel: 'Venda direta', units: 1,
    cost: 10, price: 30, fees: 0, estimated: false, taxPending: false, date: '2026-12-14', inputs }] }));
});
