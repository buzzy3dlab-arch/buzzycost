import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, calculateQuote, evaluateSale, printingMinutes, profitPerPrintHour, quoteCopySafety, roundCommercialPrice, type PricingInput } from '../src/pricing.ts';
import { csv, initial, parseData } from '../src/data.ts';

const printer = { price: 3000, watts: 150, life: 5000 };
const base: PricingInput = {
  units: 4, hours: 2, printer, energy: 1,
  materials: [{ grams: 98, purge: 2, price: 130 }, { grams: 45, purge: 5, price: 200 }],
  labor: 5, packaging: 1, extras: 0.5, waste: 0,
  fee: 10, fixed: 2, target: 50, mode: 'margin', discount: 20
};

test('classifica cópia de orçamento pelo lucro e pela margem após taxas', () => {
  const rate = { fee: 10, fixed: 2 };
  assert.equal(quoteCopySafety(evaluateSale(10, 2, 17, rate, 40)), 'loss');
  assert.equal(quoteCopySafety(evaluateSale(15, 2, 17, rate, 40)), 'below-margin');
  assert.equal(quoteCopySafety(evaluateSale(20, 2, 17, rate, 40)), 'eligible');
});

test('arredonda para cima em degraus comerciais, conservando os preços já redondos', () => {
  const examples = [[0, 0], [0.01, 0.5], [2.2, 2.5], [5.18, 5.5], [9.5, 9.5], [9.51, 10], [10, 10], [10.01, 11],
    [92.04, 93], [105.39, 106], [160.69, 161], [85.17, 86], [33.6, 34], [131.05, 132], [149.77, 150],
    [77.84, 78], [42.83, 43]];
  for (const [value, expected] of examples) assert.equal(roundCommercialPrice(value), expected);
});

test('arredonda o preço final e conserva a meta com desconto e taxa por pedido', () => {
  const exact = calculate(base);
  const rounded = calculateQuote(base);
  assert.equal(rounded.unitCost, exact.unitCost);
  assert.equal(rounded.unitSale, 23);
  assert.equal(rounded.unitList, 28.75);
  assert.equal(rounded.revenue, 92);
  assert.equal(rounded.fees, 11.2);
  assert.ok(rounded.margin >= base.target);
  assert.equal(rounded.profit, evaluateSale(23, base.units, rounded.cost, base, 40).profit);
  for (const discount of [0, 0.1, 7.45, 33.33, 52.17, 99.99]) {
    for (const mode of ['margin', 'markup'] as const) {
      const quote = calculateQuote({ ...base, mode, discount });
      assert.equal(Math.round(quote.unitList * (1 - discount / 100) * 100) / 100, quote.unitSale);
      assert.ok((mode === 'margin' ? quote.margin : quote.markup) >= base.target);
    }
  }
});

test('arredonda o piso de negociação preservando a margem mínima', () => {
  const input = { ...base, units: 1, hours: 1, materials: [{ grams: 21, purge: 0, price: 130 }],
    labor: 0, packaging: 0, extras: 0, fee: 4.69, fixed: 0.35, target: 55, discount: 0 };
  const result = calculateQuote(input, 40);
  assert.equal(result.negotiationUnit, 7);
  assert.ok(evaluateSale(7, input.units, result.cost, input, 40).meetsMargin);
  assert.equal(result.unitSale, 10);
});

test('aceita a duração do fatiador em horas e minutos inteiros', () => {
  assert.equal(printingMinutes('1', '35'), 95);
  assert.equal(printingMinutes('', '45'), 45);
  assert.equal(printingMinutes('0', '1'), 1);
  assert.equal(printingMinutes('2', ''), 120);
  for (const [hours, minutes] of [['', ''], ['1.5', '0'], ['0', '60'], ['-1', '10']]) {
    assert.throws(() => printingMinutes(hours, minutes));
  }
});

test('exige um tempo de impressão maior que zero', () => {
  for (const [hours, minutes] of [['0', ''], ['', '0'], ['0', '0']]) {
    assert.throws(() => printingMinutes(hours, minutes), /pelo menos 1 minuto/);
  }
});

test('agrega cores, purga, tempo de máquina e embalagem do lote', () => {
  const result = calculate(base);
  assert.equal(result.material, 23);
  assert.equal(result.electricity, 0.3);
  assert.equal(result.depreciation, 1.2);
  assert.equal(result.cost, 34);
  assert.equal(result.unitCost, 8.5);
  assert.equal(result.unitList, 28.13);
  assert.equal(result.unitSale, 22.51);
  assert.equal(result.revenue, 90.04);
  assert.equal(result.fees, 11);
  assert.equal(result.breakEvenUnit, 10);
  assert.equal(result.unitProfit.toFixed(2), '11.26');
  assert.ok(result.margin >= 50);
});

test('multiplica o acabamento por peça sem alterar a mão de obra do lote', () => {
  const result = calculate({ ...base, finishing: 2.5 });
  assert.equal(result.cost, 44);
  assert.equal(result.unitCost, 11);
  assert.throws(() => calculate({ ...base, finishing: -1 }));
});

test('simula uma oferta com a tarifa fixa uma vez por pedido e compara o lucro dos canais', () => {
  const result = calculate(base);
  const offer = evaluateSale(18, base.units, result.cost, base, 40);
  assert.equal(offer.revenue, 72);
  assert.equal(offer.fees, 9.2);
  assert.equal(offer.unitProfit.toFixed(2), '7.20');
  assert.equal(offer.meetsMargin, true);
  const samePriceDirect = evaluateSale(18, base.units, result.cost, { fee: 0, fixed: 0 }, 40);
  assert.equal(samePriceDirect.unitProfit, 9.5);
  assert.equal(evaluateSale(17.99, base.units, result.cost, base, 40).meetsMargin, false);
  assert.ok(evaluateSale(8, base.units, result.cost, base, 40).profit < 0);
  assert.equal(evaluateSale(0, base.units, result.cost, base, 40).meetsMargin, false);
});

test('usa o mesmo cálculo de taxas no preço ideal e na oferta digitada', () => {
  const quote = calculate(base);
  const offer = evaluateSale(quote.unitSale, base.units, quote.cost, base, quote.minimumMargin);
  assert.equal(offer.unitProfit, quote.unitProfit);
  assert.equal(offer.margin, quote.margin);
  assert.equal(offer.fees, quote.fees);
});

test('calcula o lucro do lote por hora de impressão no preço ideal e na oferta', () => {
  const quote = calculate(base);
  const offer = evaluateSale(19.9, base.units, quote.cost, base, quote.minimumMargin);
  assert.equal(profitPerPrintHour(quote.profit, base.hours)?.toFixed(2), '22.52');
  assert.equal(profitPerPrintHour(offer.profit, base.hours)?.toFixed(2), '17.82');
  assert.equal(profitPerPrintHour(-6, 0.5), -12);
  assert.equal(profitPerPrintHour(20, 0), null);
});

test('markup incide sobre custo e absorve as taxas de canal', () => {
  const result = calculate({ ...base, mode: 'markup', discount: 0 });
  assert.equal(result.unitSale, 14.73);
  assert.equal(result.revenue, 58.92);
  assert.ok(result.markup >= 50);
});

test('usa reserva apenas sobre custos de impressão', () => {
  const result = calculate({ ...base, waste: 10 });
  assert.equal(result.reserve, 2.45);
  assert.equal(result.cost, 36.45);
});

test('compensa o arredondamento da taxa em vendas de poucos centavos', () => {
  const result = calculate({ ...base, units: 1, hours: 0, materials: [], labor: 0, packaging: 0,
    extras: 0.011, fixed: 0, fee: 50, target: 40, discount: 0 });
  assert.equal(result.breakEvenUnit, 0.04);
  assert.equal(result.negotiationUnit, 0.16);
  assert.ok(result.margin >= 40);
});

test('sugere o preço acima do último centavo que derruba a margem no cartão', () => {
  const input = { ...base, units: 1, hours: 1, materials: [{ grams: 21, purge: 0, price: 130 }],
    labor: 0, packaging: 0, extras: 0, fee: 4.69, fixed: 0.35, target: 55, discount: 0 };
  const result = calculate(input, 40);
  assert.equal(evaluateSale(6.92, input.units, result.cost, input, 40).meetsMargin, true);
  assert.equal(evaluateSale(6.93, input.units, result.cost, input, 40).meetsMargin, false);
  assert.equal(result.negotiationUnit, 6.94);
  for (let cents = 694; cents <= Math.round(result.unitSale * 100) + 200; cents++) {
    assert.ok(evaluateSale(cents / 100, input.units, result.cost, input, 40).meetsMargin);
  }
});

test('calcula o preço de negociação por peça sobre o total após desconto e taxas do pedido', () => {
  const result = calculate(base);
  assert.equal(result.negotiationUnit, 18);
  assert.equal(result.minimumMargin, 40);
  const finalTotal = result.negotiationUnit * base.units;
  assert.ok((finalTotal - result.cost - (finalTotal * base.fee / 100 + base.fixed)) / finalTotal >= 0.4);
  assert.ok(result.negotiationUnit < result.unitSale);
  assert.ok(result.negotiationUnit > result.breakEvenUnit);
  assert.equal(calculate(base, 45).negotiationUnit, 20);
});

test('mantém o preço ideal e omite o preço de negociação se ele não atinge a margem desejada', () => {
  assert.equal(calculate({ ...base, target: 35 }).negotiationUnit, null);
  assert.equal(calculate({ ...base, mode: 'markup', target: 25 }).negotiationUnit, null);
  assert.equal(calculate({ ...base, fee: 62, target: 20 }).negotiationUnit, null);
  assert.equal(calculate(base, 50).negotiationUnit, 22.5);
});

test('recusa percentuais inviáveis, custos negativos e quantidades inválidas', () => {
  for (const override of [{ fee: 50 }, { discount: 100 }, { units: 1.4 }, { units: 0 },
    { hours: -1 }, { printer: { ...printer, life: 0 } }, { energy: Infinity }]) {
    assert.throws(() => calculate({ ...base, ...override }));
  }
});

test('valida backups e conserva as premissas iniciais', () => {
  const data = initial();
  assert.equal(parseData(JSON.parse(JSON.stringify(data))).printers[0].name, 'Creality Hi');
  assert.equal(data.printers[0].price, 3000);
  assert.equal(data.filaments[0].price, 130);
  assert.deepEqual(data.settings, { energy: 1, target: 55, profile: 'Pessoa física', marginVersion: 1 });
  assert.equal(data.channels[0].confirmed, false);
  const settings = { ...data.settings, defaultFinishing: 2.5, defaultPackaging: 1.2 };
  assert.deepEqual(parseData({ ...data, settings }).settings, settings);
  assert.throws(() => parseData({ ...data, settings: { ...settings, defaultFinishing: -1 } }));
  assert.throws(() => parseData({ ...data, version: 2 }));
  assert.throws(() => parseData({ ...data, printers: [data.printers[0], data.printers[0]] }));
  assert.throws(() => parseData({ ...data, filaments: [{ id: 'x', name: 'PLA', price: -1 }] }));
  assert.throws(() => parseData({ ...data, sales: [{ id: 'x', name: 'Peça', date: '2026-02-30',
    units: 1, revenue: 1, cost: 0, fees: 0 }] }));
});

test('escapa células de CSV e preserva valores numéricos negativos', () => {
  assert.equal(csv([['=1+1', '  +1', 'a";b', -12.5]]), '\uFEFF"\'=1+1";"\'  +1";"a"";b";"-12,5"');
});
