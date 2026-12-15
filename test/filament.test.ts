import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Supply } from '../src/data.ts';
import { filamentOnScale, filamentSummary, rollInUse, rollLevel, supplyStock } from '../src/supplies.ts';

const line = (extra: Partial<Supply> = {}): Supply => ({ id: 'preto', name: 'PLA Preto', filamentType: 'pla', minimum: 300, purchases: [], ...extra });

test('desconta o carretel vazio do peso da balança', () => {
  assert.equal(filamentOnScale(830, 200), 630);
  assert.equal(filamentOnScale(1900, 200, 2), 1500);
  assert.equal(filamentOnScale(150, 200), 0);
  assert.equal(filamentOnScale(830.6, 0), 831);
});

test('cadastra um rolo já em uso com o custo do rolo cheio e o saldo pesado', () => {
  const roll = rollInUse(line({ spoolWeight: 200, color: '#111111' }),
    { bought: '2026-11-20', weighed: '2026-12-07', fullWeight: 1000, price: 120, left: 630, note: 'Rolo já em uso' });
  assert.equal(supplyStock(roll).quantity, 630);
  assert.equal(roll.purchases[0].total / roll.purchases[0].quantity, 0.12);
  assert.deepEqual(rollLevel(roll), { grams: 630, rolls: 0.63, fill: 0.63 });
  // A compra seguinte entra no saldo normalmente.
  const next = { ...roll, purchases: [...roll.purchases, { id: 'novo', date: '2026-12-07', quantity: 1000, total: 110 }] };
  assert.equal(supplyStock(next).quantity, 1630);
  assert.equal(rollLevel(next).fill, 1);
  // O documento salvo continua válido.
  assert.doesNotThrow(() => parseData({ ...initial(), supplies: [next] }));
  // Rolo lacrado não cria contagem.
  assert.equal(rollInUse(line(), { bought: '2026-12-07', weighed: '2026-12-07', fullWeight: 1000, price: 120, left: 1000 }).stockCounts, undefined);
});

test('resume o filamento em estoque e ignora insumos comuns e arquivados', () => {
  const supplies: Supply[] = [
    line({ purchases: [{ id: 'a', date: '2026-12-01', quantity: 1000, total: 120 }] }),
    line({ id: 'branco', name: 'PLA Branco', purchases: [{ id: 'b', date: '2026-12-01', quantity: 500, total: 50 }] }),
    line({ id: 'velho', name: 'PETG velho', archived: true, purchases: [{ id: 'c', date: '2026-12-01', quantity: 1000, total: 100 }] }),
    { id: 'argola', name: 'Argola', purchases: [{ id: 'd', date: '2026-12-01', quantity: 100, total: 10 }] }
  ];
  assert.deepEqual(filamentSummary(supplies), { grams: 1500, value: 170, lines: 2 });
});

test('avisa ao abrir o app sobre os insumos acabando, uma vez por sessão, e volta quando outro acaba', async () => {
  const { lowStockAlert } = await import('../src/supplies.ts');
  const preto = line({ purchases: [{ id: 'a', date: '2026-12-01', quantity: 250, total: 30 }] });
  const argola: Supply = { id: 'argola', name: 'Argola', minimum: 20, purchases: [{ id: 'b', date: '2026-12-01', quantity: 50, total: 5 }],
    consumptions: [{ id: 'c', date: '2026-12-02', quantity: 50 }] };
  const cheio = line({ id: 'branco', name: 'PLA Branco', purchases: [{ id: 'd', date: '2026-12-01', quantity: 1000, total: 120 }] });
  const alert = lowStockAlert([preto, argola, cheio]);
  assert.deepEqual(alert?.items.map(({ supply, quantity, unit }) => [supply.id, quantity, unit]), [['argola', 0, 'un.'], ['preto', 250, 'g']]);
  assert.equal(lowStockAlert([preto, argola, cheio], ['argola', 'preto']), null);
  assert.equal(lowStockAlert([preto, argola, cheio], ['preto'])?.items.length, 2);
  assert.equal(lowStockAlert([cheio]), null);
  assert.equal(lowStockAlert([{ ...preto, archived: true }]), null);
});

test('corrige o valor e o peso da última compra pelo rolo', async () => {
  const { fixPurchase, purchaseAsRolls, latestSupplyPurchase } = await import('../src/supplies.ts');
  assert.deepEqual(purchaseAsRolls({ quantity: 2000, total: 220 }, 1000), { rolls: 2, weight: 1000, price: 110 });
  assert.deepEqual(purchaseAsRolls({ quantity: 750, total: 90 }, 1000), { rolls: 1, weight: 750, price: 90 });
  // Rolo lacrado com o valor errado: o custo muda e o saldo segue a compra.
  const sealed = line({ id: 'lacrado', purchases: [{ id: 'a', date: '2026-12-01', quantity: 1000, total: 1200 }] });
  const fixed = fixPurchase(sealed, 'a', { quantity: 1000, total: 120, date: '2026-12-01' });
  assert.equal(latestSupplyPurchase(fixed)!.total / 1000, 0.12);
  assert.equal(supplyStock(fixed).quantity, 1000);
  // Rolo aberto: corrigir o valor não muda o saldo pesado.
  const open = rollInUse(line(), { bought: '2026-11-20', weighed: '2026-12-07', fullWeight: 1000, price: 12, left: 630 });
  const openFixed = fixPurchase(open, open.purchases[0].id, { quantity: 1000, total: 120, date: '2026-11-20' });
  assert.equal(supplyStock(openFixed).quantity, 630);
  assert.equal(openFixed.purchases[0].total, 120);
  assert.doesNotThrow(() => parseData({ ...initial(), supplies: [openFixed, fixed] }));
});

test('separa os filamentos por tipo, em ordem alfabética, com o total e quantos estão acabando', async () => {
  const { filamentGroups } = await import('../src/supplies.ts');
  const buy = (quantity: number) => [{ id: `c${quantity}`, date: '2026-12-01', quantity, total: 100 }];
  const groups = filamentGroups([
    line({ id: 'pv', name: 'PLA Vermelho', purchases: buy(1000) }),
    line({ id: 'gb', name: 'PETG Branco', filamentType: 'petg', purchases: buy(200) }),
    line({ id: 'pa', name: 'PLA Azul', purchases: buy(500) }),
    line({ id: 'gp', name: 'PETG Preto', filamentType: 'petg', purchases: buy(1000) })
  ]);
  assert.deepEqual(groups.map(group => [group.type, group.items.map(item => item.name), group.grams, group.low]), [
    ['pla', ['PLA Azul', 'PLA Vermelho'], 1500, 0],
    ['petg', ['PETG Branco', 'PETG Preto'], 1200, 1]
  ]);
  assert.deepEqual(filamentGroups([]), []);
});

test('cadastra vários rolos abertos da mesma cor, pesados um a um, e lacrados junto', async () => {
  const { filamentOnRolls } = await import('../src/supplies.ts');
  assert.deepEqual(filamentOnRolls([830, 610, 150], 200, 1000), { each: [630, 410, 0], total: 1040 });
  assert.deepEqual(filamentOnRolls([1300], 200, 1000), { each: [1000], total: 1000 });
  // 2 abertos (630 g + 410 g) e 1 lacrado de 1 kg, a R$ 120 cada.
  const rolls = rollInUse(line(), { bought: '2026-11-20', weighed: '2026-12-07', fullWeight: 1000, price: 120, left: 1040 + 1000, rolls: 3 });
  assert.deepEqual(rolls.purchases.map(({ quantity, total }) => [quantity, total]), [[3000, 360]]);
  assert.equal(supplyStock(rolls).quantity, 2040);
  assert.equal(rollLevel(rolls).rolls, 2.04);
  assert.doesNotThrow(() => parseData({ ...initial(), supplies: [rolls] }));
});

test('avisa quando o rolo de uma peça do catálogo ficou mais caro e revisa com o valor de hoje', async () => {
  const { filamentPriceRises, withCurrentRollPrices } = await import('../src/supplies.ts');
  const branco = { id: 'branco', name: 'PLA Branco', filamentType: 'pla' as const,
    purchases: [{ id: 'c1', date: '2026-12-01', quantity: 1000, total: 90 }] };
  const inputs = { printerId: 'p', channelId: 'direct', minutes: 60, filament: { type: 'pla' as const, pricePerKg: 90 },
    materials: [{ grams: 50, purge: 0, supplyId: 'branco' }], labor: 0, packaging: 0, extras: 0, waste: 0,
    mode: 'margin' as const, target: 55, discount: 0 };
  assert.deepEqual(filamentPriceRises({ inputs }, [branco]), []);
  const dearer = { ...branco, purchases: [...branco.purchases, { id: 'c2', date: '2026-12-05', quantity: 1000, total: 120 }] };
  assert.deepEqual(filamentPriceRises({ inputs }, [dearer]).map(({ from, to }) => [from, to]), [[90, 120]]);
  assert.equal(withCurrentRollPrices(inputs, [dearer]).filament?.pricePerKg, 120);
  // Mais barato não avisa.
  const cheaper = { ...branco, purchases: [...branco.purchases, { id: 'c2', date: '2026-12-05', quantity: 1000, total: 80 }] };
  assert.deepEqual(filamentPriceRises({ inputs }, [cheaper]), []);
});

test('reserva o filamento da fila e prevê quando o rolo acaba no ritmo atual', async () => {
  const { reservedSupplies, supplyForecast, supplyRunningOut } = await import('../src/supplies.ts');
  const day = '2026-12-08';
  const consumptions = [{ id: 'a', date: '2026-11-20', quantity: 200 }, { id: 'b', date: '2026-12-01', quantity: 100 },
    { id: 'velho', date: '2026-10-01', quantity: 50 }];
  const branco: Supply = { id: 'branco', name: 'PLA Branco', filamentType: 'pla', minimum: 100,
    purchases: [{ id: 'c', date: '2026-10-01', quantity: 1000, total: 100 }], consumptions };
  // 300 g nos últimos 30 dias = 10 g/dia; sobram 650 g.
  assert.deepEqual(supplyForecast(branco, day), { perDay: 10, free: 650, days: 65 });
  const order = { id: 'o', name: 'Vaso', units: 1, total: 50, status: 'queued' as const, updatedAt: '2026-12-08T10:00:00.000Z', payments: [],
    productionPlan: { units: 1, inputs: { printerId: 'p', channelId: 'direct', minutes: 60, materials: [{ grams: 560, purge: 0, supplyId: 'branco' }],
      labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin' as const, target: 55, discount: 0 } } };
  const reserved = reservedSupplies([order, { ...order, id: 'p', status: 'printing' as const }], [branco]);
  assert.deepEqual([...reserved], [['branco', 560]]);
  assert.equal(supplyForecast(branco, day, 560)?.days, 9);
  // A fila leva o rolo abaixo do mínimo: entra em "vai acabar logo".
  const soon = supplyRunningOut([branco], day, reserved);
  assert.equal(soon.length, 1);
  assert.equal(soon[0].free, 90);
  assert.deepEqual(supplyRunningOut([branco], day, new Map()), []);
  assert.equal(supplyForecast({ ...branco, consumptions: [] }, day), null);
});

test('insumo mais caro também conta como custo maior e entra no custo de reposição', async () => {
  const { costRises, withCurrentCosts } = await import('../src/supplies.ts');
  const argola = { id: 'argola', name: 'Argola', purchases: [{ id: 'a1', date: '2026-12-01', quantity: 100, total: 10 }] };
  const inputs = { printerId: 'p', channelId: 'direct', minutes: 60, filament: { type: 'pla' as const, pricePerKg: 90 },
    materials: [{ grams: 50, purge: 0 }], labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin' as const, target: 55, discount: 0,
    supplies: [{ supplyId: 'argola', name: 'Argola', unitCost: 0.1, quantity: 2, basis: 'piece' as const }] };
  assert.deepEqual(costRises({ inputs }, [argola]), []);
  const dearer = { ...argola, purchases: [...argola.purchases, { id: 'a2', date: '2026-12-06', quantity: 100, total: 25 }] };
  assert.deepEqual(costRises({ inputs }, [dearer]), [{ id: 'argola', name: 'Argola', from: 0.1, to: 0.25, unit: 'un.' }]);
  assert.equal(withCurrentCosts(inputs, [dearer]).supplies?.[0].unitCost, 0.25);
  // Sem compra registrada, mantém o custo da cotação.
  assert.equal(withCurrentCosts(inputs, []).supplies?.[0].unitCost, 0.1);
});
