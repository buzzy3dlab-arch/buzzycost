import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, printingMinutes, type PricingInput } from '../src/pricing.ts';
import { csv, initial, parseData } from '../src/data.ts';

const printer = { price: 3000, watts: 150, life: 5000 };
const base: PricingInput = {
  units: 4, hours: 2, printer, energy: 1,
  materials: [{ grams: 98, purge: 2, price: 130 }, { grams: 45, purge: 5, price: 200 }],
  labor: 5, packaging: 1, extras: 0.5, waste: 0,
  fee: 10, fixed: 2, target: 50, mode: 'margin', discount: 20
};

test('aceita a duração do fatiador em horas e minutos inteiros', () => {
  assert.equal(printingMinutes('1', '35'), 95);
  assert.equal(printingMinutes('', '45'), 45);
  assert.equal(printingMinutes('2', ''), 120);
  for (const [hours, minutes] of [['', ''], ['1.5', '0'], ['0', '60'], ['-1', '10']]) {
    assert.throws(() => printingMinutes(hours, minutes));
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
  assert.equal(result.negotiationUnit, 0.12);
  assert.ok(result.margin >= 40);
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
  assert.throws(() => parseData({ ...data, version: 2 }));
  assert.throws(() => parseData({ ...data, printers: [data.printers[0], data.printers[0]] }));
  assert.throws(() => parseData({ ...data, filaments: [{ id: 'x', name: 'PLA', price: -1 }] }));
  assert.throws(() => parseData({ ...data, sales: [{ id: 'x', name: 'Peça', date: '2026-02-30',
    units: 1, revenue: 1, cost: 0, fees: 0 }] }));
});

test('escapa células de CSV e preserva valores numéricos negativos', () => {
  assert.equal(csv([['=1+1', '  +1', 'a";b', -12.5]]), '\uFEFF"\'=1+1";"\'  +1";"a"";b";"-12,5"');
});
