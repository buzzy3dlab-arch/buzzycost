import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Registry } from '../src/components/registry.tsx';
import { defaultNuvemshop, nuvemshopRate, nuvemshopPlans, type NuvemshopDays } from '../src/nuvemshop.ts';
import { initial, parseData } from '../src/data.ts';
import { calculate } from '../src/pricing.ts';

test('aplica a taxa de cartão por plano e prazo e soma a tarifa fixa', () => {
  const table = [
    [4.69, 5.19, 5.69],
    [4.19, 4.69, 5.19],
    [3.69, 4.19, 4.69],
    [3.29, 3.69, 3.99]
  ];
  for (const [i, plan] of nuvemshopPlans.entries()) {
    const days: NuvemshopDays[] = [30, 14, 2];
    for (const [j, day] of days.entries()) {
      const rate = nuvemshopRate({ plan, days: day, confirmed: true }, 'card');
      assert.equal(rate.fee, table[i][j]);
      assert.equal(rate.fixed, 0.35);
      assert.equal(rate.confirmed, true);
    }
  }
  assert.equal(nuvemshopRate(defaultNuvemshop, 'card', 1.11).fee, 5.8);
  assert.equal(nuvemshopRate(defaultNuvemshop, 'card').confirmed, false);
});

test('distingue Pix, boleto e outros provedores', () => {
  assert.deepEqual(nuvemshopRate(defaultNuvemshop, 'pix'), { name: 'Nuvemshop · Pix', fee: 0.99, fixed: 0, confirmed: true });
  assert.equal(nuvemshopRate(defaultNuvemshop, 'boleto').fixed, 2.39);
  assert.equal(nuvemshopRate({ ...defaultNuvemshop, plan: 'essencial' }, 'external', 3.5, 0.29).fee, 5.5);
  assert.equal(nuvemshopRate({ ...defaultNuvemshop, plan: 'escala' }, 'external', 0, 0.29).fixed, 0.29);
  assert.throws(() => nuvemshopRate(defaultNuvemshop, 'external'));
  assert.throws(() => nuvemshopRate(defaultNuvemshop, 'card', 99));
});

test('cobra a tarifa fixa uma vez por lote e preserva os dados de contas anteriores', () => {
  const { fee, fixed } = nuvemshopRate(defaultNuvemshop, 'boleto');
  const result = calculate({
    units: 10, hours: 0, materials: [], printer: { price: 0, watts: 0, life: 1 }, energy: 0,
    labor: 20, packaging: 0, extras: 0, waste: 0, fee, fixed, target: 55, mode: 'margin', discount: 0
  });
  assert.equal(result.fees, 2.39);
  assert.equal(result.unitSale, 4.98);
  assert.equal(parseData(initial()).settings.nuvemshop, undefined);
  const data = initial();
  assert.deepEqual(parseData({ ...data, settings: { ...data.settings, nuvemshop: defaultNuvemshop } }).settings.nuvemshop, defaultNuvemshop);
});

test('exibe o canal integrado em Canais de venda, mesmo sem cadastro manual', () => {
  const data = { ...initial(), channels: [] };
  const view = renderToStaticMarkup(createElement(Registry, { kind: 'channels', data, busy: false, save: async () => true }));
  assert.match(view, /<h2[^>]*>Nuvemshop<\/h2>/);
  assert.match(view, /Configurar Nuvemshop/);
  assert.match(view, /Começo .*30 dias/);
  assert.match(view, /4,69% \+ R\$\s0,35/);
  assert.match(view, /0,99%/);
  assert.match(view, /R\$\s2,39/);
});

test('exibe no cadastro as taxas do plano salvo usado para precificar', () => {
  const initialData = initial();
  const profile = { plan: 'escala', days: 2, confirmed: true } as const;
  const data = parseData({ ...initialData, settings: { ...initialData.settings, nuvemshop: profile } });
  const rate = nuvemshopRate(data.settings.nuvemshop ?? defaultNuvemshop, 'card');
  const view = renderToStaticMarkup(createElement(Registry, { kind: 'channels', data, busy: false, save: async () => true }));
  assert.match(view, /Escala .*2 dias/);
  assert.ok(view.includes(`${String(rate.fee).replace('.', ',')}%`));
  assert.match(view, /Confirmada na loja/);
  assert.match(view, /Venda direta/);
});
