import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData, type Data, type Order, type QuoteInputs, type Supply } from '../src/data.ts';
import { syncOrders } from '../src/order-sync.ts';
import { itemsTitle, orderItems, spreadTotal, withItems } from '../src/orders.ts';
import { orderPrintMinutes } from '../src/print-queue.ts';
import { approveProposal, combineSeeds, proposalMessage, proposalTotal, quickProposal } from '../src/proposals.ts';
import { allocateReadyUnits, countReadyStock, orderStockNeeds, planFilamentGrams, readyStock, readyStocks, saleSupplyNeeds, supplyStock } from '../src/supplies.ts';

const day = '2026-12-07';
const at = '2026-12-07T10:00:00.000Z';
const inputs = (minutes: number, grams: number, type: 'pla' | 'petg' = 'pla'): QuoteInputs => ({
  printerId: 'creality-hi', channelId: 'direct', minutes, materials: [{ grams, purge: 2 }],
  filament: { type, pricePerKg: 120 },
  labor: 0, packaging: 0, extras: 0, waste: 0, mode: 'margin', target: 55, discount: 0
});
const pricing = { cost: 10, rate: { fee: 0, fixed: 0, confirmed: true }, minimumMargin: 30 };
const roll = (id: string, type: 'pla' | 'petg', grams = 1000): Supply => ({
  id, name: `${type.toUpperCase()} ${id}`, filamentType: type, minimum: 300,
  purchases: [{ id: `c-${id}`, date: '2026-12-01', quantity: grams, total: 120 }]
});

test('soma várias peças num orçamento e divide o desconto entre elas na encomenda', () => {
  const seed = combineSeeds([
    { name: 'Chaveiro', units: 10, unitPrice: 7.5, productId: 'chaveiro', productionPlan: { units: 10, inputs: inputs(100, 50) }, pricing },
    { name: 'Vaso', units: 1, unitPrice: 45, productionPlan: { units: 1, inputs: inputs(240, 120, 'petg') }, pricing: { ...pricing, cost: 20 } }
  ]);
  assert.equal(seed.name, 'Chaveiro + Vaso');
  assert.equal(seed.units, 11);
  assert.equal(seed.pricing.cost, 30);
  const proposal = { ...quickProposal(initial(), seed, 'Ana', day, 'p1'), total: 110 };
  assert.equal(proposalTotal({ ...proposal, total: undefined }), 120);
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify({ ...initial(), proposals: [proposal] }))));
  assert.match(proposalMessage(proposal, { depositPercent: 0 }), /• Chaveiro · 10 un\. · R\$\s?75,00\n• Vaso · 1 un\. · R\$\s?45,00[\s\S]+Total com desconto: R\$\s?110,00/);

  const approved = approveProposal({ ...initial(), proposals: [{ ...proposal, description: 'Chaveiros azuis' }] }, 'p1', 'o1', at)!;
  const order = approved.orders[0];
  assert.equal(order.status, 'file');
  assert.equal(order.notes, 'Chaveiros azuis');
  assert.deepEqual(order.items?.map(item => item.total), [68.75, 41.25]);
  assert.equal(order.total, 110);
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify(approved))));
});

test('divide totais em centavos exatos', () => {
  assert.deepEqual(spreadTotal([10, 10, 10], 10), [3.33, 3.33, 3.34]);
  assert.deepEqual(spreadTotal([0, 0], 5), [5, 0]);
  assert.equal(itemsTitle([{ name: 'A' }, { name: 'B' }, { name: 'C' }]), 'A + 2 peças');
});

test('encomenda com várias peças soma tempo, insumos, filamento e custo da venda', () => {
  const base: Order = { id: 'o', name: 'x', units: 1, total: 0, status: 'queued', updatedAt: at, payments: [] };
  const order = withItems(base, [
    { id: 'a', name: 'Chaveiro', units: 20, total: 150, productionPlan: { units: 10, inputs: inputs(100, 50) } },
    { id: 'b', name: 'Vaso', units: 1, total: 45, productionPlan: { units: 1, inputs: inputs(240, 120, 'petg') } }
  ]);
  assert.equal(order.name, 'Chaveiro + Vaso');
  assert.equal(order.total, 195);
  assert.equal(order.units, 21);
  assert.equal(orderItems(order).length, 2);
  const data: Data = { ...initial(), orders: [order], supplies: [roll('pla', 'pla'), roll('petg', 'petg')] };
  assert.equal(orderPrintMinutes(order, data), 440);
  assert.deepEqual([...orderStockNeeds(order, data.supplies)], [['pla', 104], ['petg', 122]]);
  assert.deepEqual([...orderStockNeeds({ ...order, filamentId: 'petg' }, data.supplies)], [['petg', 226]]);

  const printing = { ...data, orders: [{ ...order, status: 'printing' as const }] };
  const synced = syncOrders(data, printing, day, (() => { let n = 0; return () => `id-${++n}`; })()).data;
  assert.equal(supplyStock(synced.supplies[0]).quantity, 896);
  assert.equal(supplyStock(synced.supplies[1]).quantity, 878);
  const delivered = syncOrders(synced, { ...synced, orders: [{ ...synced.orders[0], status: 'delivered' }] }, day).data;
  const sale = delivered.sales[0];
  assert.equal(sale.revenue, 195);
  assert.ok(sale.cost > 0);
  assert.equal(sale.estimated, true);
  const back = syncOrders(delivered, { ...delivered, orders: [{ ...delivered.orders[0], status: 'queued' }] }, day).data;
  assert.equal(supplyStock(back.supplies[0]).quantity, 1000);
  assert.equal(withItems(order, [order.items![0]]).items, undefined);
});

test('venda manual de peça do catálogo também desconta o filamento', () => {
  assert.equal(planFilamentGrams({ units: 2, inputs: inputs(10, 30) }, 5), 80);
  const product = { id: 'v', name: 'Vaso', channel: 'Venda direta', units: 1, cost: 10, price: 30, fees: 0, estimated: false,
    taxPending: false, date: day, inputs: inputs(60, 100) };
  assert.deepEqual([...saleSupplyNeeds({ units: 2, productId: 'v' }, [product], [roll('pla', 'pla')])], [['pla', 204]]);
  assert.deepEqual([...saleSupplyNeeds({ units: 2, productId: 'v' }, [product], [])], []);
});

test('com várias cores do mesmo tipo, não desconta de um rolo qualquer: espera a escolha', async () => {
  const { filamentFor, rollToChoose } = await import('../src/supplies.ts');
  const { supplyShortages } = await import('../src/attention.ts');
  const verde = { ...roll('verde', 'pla', 100), name: 'PLA Verde Velvet' };
  const branco = { ...roll('branco', 'pla'), name: 'PLA Branco' };
  const order: Order = { id: 'jesus', name: 'Mini Jesus', units: 1, total: 30, status: 'queued', updatedAt: at, payments: [],
    productionPlan: { units: 1, inputs: inputs(60, 300) } };
  const supplies = [verde, branco, roll('petg', 'petg')];
  // Nenhum rolo escolhido: nenhum é reservado nem descontado, e não aparece "faltam insumos" por causa do verde.
  assert.equal(filamentFor(supplies, 'pla'), undefined);
  assert.deepEqual([...orderStockNeeds(order, supplies)], []);
  assert.equal(supplyShortages({ ...initial(), orders: [order], supplies }).size, 0);
  assert.deepEqual(rollToChoose(order, supplies), { type: 'pla', grams: 302 });
  // Escolhido o branco, desconta só dele.
  assert.equal(rollToChoose({ ...order, filamentId: 'branco' }, supplies), null);
  assert.deepEqual([...orderStockNeeds({ ...order, filamentId: 'branco' }, supplies)], [['branco', 302]]);
  // Um único rolo do tipo continua automático.
  assert.equal(filamentFor([branco, roll('petg', 'petg')], 'pla')?.id, 'branco');
  assert.equal(rollToChoose(order, [branco]), null);

  // Encomenda já em produção sem rolo: escolher o rolo depois dá a baixa nele.
  const data: Data = { ...initial(), orders: [{ ...order, status: 'printing' }], supplies };
  const picked = syncOrders(data, { ...data, orders: [{ ...data.orders[0], filamentId: 'branco' }] }, day).data;
  assert.equal(supplyStock(picked.supplies[1]).quantity, 698);
  assert.equal(supplyStock(picked.supplies[0]).quantity, 100);

  // Venda manual: desconta do rolo escolhido na venda.
  const product = { id: 'p', name: 'Mini Jesus', channel: 'Direta', units: 1, cost: 10, price: 30, fees: 0, estimated: false, taxPending: false,
    date: day, inputs: inputs(60, 300) };
  const sale = { id: 's', name: 'Mini Jesus', units: 2, revenue: 60, cost: 20, fees: 0, date: day, productId: 'p' };
  assert.deepEqual([...saleSupplyNeeds(sale, [product], supplies)], []);
  assert.deepEqual([...saleSupplyNeeds({ ...sale, filamentId: 'branco' }, [product], supplies)], [['branco', 604]]);
});

test('escolher o rolo certo devolve o filamento descontado por engano', () => {
  const verde = { ...roll('verde', 'pla'), name: 'PLA Verde Velvet',
    consumptions: [{ id: 'erro', date: day, orderId: 'jesus', quantity: 302, note: 'Mini Jesus' }] };
  const order: Order = { id: 'jesus', name: 'Mini Jesus', units: 1, total: 30, status: 'printing', updatedAt: at, payments: [],
    productionPlan: { units: 1, inputs: inputs(60, 300) } };
  const data: Data = { ...initial(), orders: [order], supplies: [verde, roll('branco', 'pla')] };
  assert.equal(supplyStock(verde).quantity, 698);
  // Ao escolher o rolo certo na encomenda, o verde recebe de volta e a baixa sai do branco.
  const next = syncOrders(data, { ...data, orders: [{ ...order, filamentId: 'branco' }] }, day).data;
  assert.equal(supplyStock(next.supplies[0]).quantity, 1000);
  assert.equal(supplyStock(next.supplies[1]).quantity, 698);
});

test('peça do catálogo com o peso de cada cor: baixa cada rolo só quando a encomenda entra em produção', async () => {
  const { NO_FILAMENT, rollToChoose, rollPricePerKg, planMainRoll } = await import('../src/supplies.ts');
  const { makePricingInput } = await import('../src/catalog.ts');
  const { calculateProductionCosts } = await import('../src/pricing.ts');
  const branco = { ...roll('branco', 'pla'), name: 'PLA Branco', purchases: [{ id: 'c-b', date: day, quantity: 1000, total: 89.9 }] };
  const preto = { ...roll('preto', 'pla'), name: 'PLA Preto' };
  const supplies = [roll('verde', 'pla'), branco, preto];
  assert.equal(rollPricePerKg(branco), 89.9);
  // Cotado para 2 peças: 60 g de branco + 4 g de purga, 10 g de preto, com o valor de cada rolo.
  const quote: QuoteInputs = { ...inputs(90, 0), filament: { type: 'pla', pricePerKg: 89.9 },
    materials: [{ grams: 60, purge: 4, supplyId: 'branco' }, { grams: 10, purge: 0, supplyId: 'preto', pricePerKg: 120 }] };
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify({ ...initial(), supplies,
    products: [{ id: 'anjo', name: 'Anjo', channel: 'Venda direta', units: 2, cost: 10, price: 30, fees: 0, estimated: false,
      taxPending: false, date: day, inputs: quote }] }))));
  const printer = initial().printers[0];
  const { material } = calculateProductionCosts(makePricingInput(quote, 2, printer, 1, { fee: 0, fixed: 0 }));
  assert.equal(Math.round(material * 100) / 100, Math.round((64 * 89.9 + 10 * 120) / 10) / 100);
  assert.equal(planMainRoll({ units: 2, inputs: quote }, supplies)?.id, 'branco');

  // Salvar no catálogo não mexe no estoque; a encomenda de 3 peças desconta cada cor do seu rolo.
  const order: Order = { id: 'o', name: 'Anjo', productId: 'anjo', units: 3, total: 45, status: 'queued', updatedAt: at, payments: [],
    productionPlan: { units: 2, inputs: quote } };
  assert.equal(rollToChoose(order, supplies), null);
  assert.deepEqual([...orderStockNeeds(order, supplies)], [['branco', 96], ['preto', 15]]);
  const data: Data = { ...initial(), orders: [order], supplies };
  const queued = syncOrders(data, { ...data, orders: [{ ...order, notes: 'sem pressa' }] }, day).data;
  assert.equal(supplyStock(queued.supplies[1]).quantity, 1000);
  const printing = syncOrders(queued, { ...queued, orders: [{ ...queued.orders[0], status: 'printing' }] }, day).data;
  assert.deepEqual(printing.supplies.map(item => supplyStock(item).quantity), [1000, 904, 985]);

  // Outra cor principal na encomenda troca só o branco; "não descontar" não tira nada.
  assert.deepEqual([...orderStockNeeds({ ...order, filamentId: 'verde' }, supplies)], [['verde', 96], ['preto', 15]]);
  assert.deepEqual([...orderStockNeeds({ ...order, filamentId: NO_FILAMENT }, supplies)], []);
  // A conferência de lucro guarda um peso total: mantém as cores na mesma proporção.
  const review = { units: 3, printer, energy: 1, rate: { name: 'Direta', fee: 0, fixed: 0, confirmed: true },
    inputs: { ...quote, materials: [{ grams: 148, purge: 0 }] } };
  assert.deepEqual([...orderStockNeeds({ ...order, profitReview: review }, supplies)], [['branco', 128], ['preto', 20]]);

  // Venda manual da peça: usa os rolos da cotação, ou nenhum.
  const product = { id: 'anjo', name: 'Anjo', channel: 'Venda direta', units: 2, cost: 10, price: 30, fees: 0, estimated: false,
    taxPending: false, date: day, inputs: quote };
  const sale = { units: 1, productId: 'anjo' };
  assert.deepEqual([...saleSupplyNeeds(sale, [product], supplies)], [['branco', 32], ['preto', 5]]);
  assert.deepEqual([...saleSupplyNeeds({ ...sale, filamentId: NO_FILAMENT }, [product], supplies)], []);
  // Rolo arquivado: a cor volta para o rolo principal.
  const archived = supplies.map(item => item.id === 'preto' ? { ...item, archived: true } : item);
  assert.deepEqual([...orderStockNeeds(order, archived)], [['branco', 111]]);
});

test('falha de impressão tira o filamento perdido, entra no custo e conta nas horas da impressora', async () => {
  const { orderFailures, filamentCost } = await import('../src/supplies.ts');
  const { estimateOrderSale } = await import('../src/order-sync.ts');
  const { printedHours } = await import('../src/maintenance.ts');
  const branco = { ...roll('branco', 'pla'), name: 'PLA Branco' };
  assert.equal(filamentCost(branco, 50), 6);
  const order: Order = { id: 'o', name: 'Vaso', units: 1, total: 50, status: 'printing', updatedAt: at, payments: [],
    productionPlan: { units: 1, inputs: inputs(60, 100) } };
  const data: Data = { ...initial(), orders: [order], supplies: [branco] };
  const printing = syncOrders({ ...data, orders: [{ ...order, status: 'queued' }] }, data, day).data;
  assert.equal(supplyStock(printing.supplies[0]).quantity, 898);
  const printer = initial().printers[0];
  const failed = { ...printing.orders[0], failures: [{ id: 'f1', date: day, rolls: [{ supplyId: 'branco', grams: 50 }], cost: 6,
    minutes: 30, printerId: printer.id, note: 'Descolou' }] };
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify({ ...printing, orders: [failed] }))));
  const lost = syncOrders(printing, { ...printing, orders: [failed] }, day).data;
  assert.equal(supplyStock(lost.supplies[0]).quantity, 848);
  assert.deepEqual(orderFailures(failed), { count: 1, grams: 50, cost: 6 });
  const hours = (orders: Order[]) => printedHours({ ...lost, orders }, printer);
  assert.equal(hours(lost.orders) - hours([{ ...failed, failures: undefined }]), 0.5);
  // Voltar para A produzir devolve só o que a produção usou; o perdido continua fora.
  const back = syncOrders(lost, { ...lost, orders: [{ ...failed, status: 'queued' }] }, day).data;
  assert.equal(supplyStock(back.supplies[0]).quantity, 950);
  // Na entrega, o custo da venda inclui a perda.
  const plain = estimateOrderSale({ ...failed, failures: undefined }, lost).cost;
  assert.equal(Math.round((estimateOrderSale(failed, lost).cost - plain) * 100) / 100, 6);
  // Excluir a falha devolve o filamento.
  const undone = syncOrders(lost, { ...lost, orders: [{ ...failed, failures: undefined }] }, day).data;
  assert.equal(supplyStock(undone.supplies[0]).quantity, 898);
});

test('peças prontas: produzir para estoque desconta agora; venda e encomenda usam as prontas sem descontar de novo', async () => {
  const { readyStock } = await import('../src/supplies.ts');
  const { printedHours } = await import('../src/maintenance.ts');
  const { orderPrintMinutes: minutes } = await import('../src/print-queue.ts');
  const branco = { ...roll('branco', 'pla'), name: 'PLA Branco' };
  const quote = { ...inputs(60, 20), materials: [{ grams: 20, purge: 0, supplyId: 'branco' }] };
  const product = { id: 'chaveiro', name: 'Chaveiro', channel: 'Venda direta', units: 1, cost: 2, price: 8, fees: 0, estimated: false,
    taxPending: false, date: day, inputs: quote };
  const base: Data = { ...initial(), products: [product], supplies: [branco] };
  const run = { id: 'r1', productId: 'chaveiro', name: 'Chaveiro', units: 10, date: day };
  const made = syncOrders(base, { ...base, stockRuns: [run] }, day).data;
  assert.doesNotThrow(() => parseData(JSON.parse(JSON.stringify(made))));
  assert.equal(supplyStock(made.supplies[0]).quantity, 800);
  assert.equal(readyStock(made, 'chaveiro'), 10);
  const printer = initial().printers[0];
  assert.equal(printedHours(made, printer), 10);

  // Venda de 4 peças, 3 prontas: só 1 é impressa agora.
  const sale = { id: 's1', name: 'Chaveiro', units: 4, revenue: 32, cost: 8, fees: 0, date: day, productId: 'chaveiro', readyUnits: 3 };
  assert.deepEqual([...saleSupplyNeeds(sale, made.products, made.supplies)], [['branco', 20]]);
  const sold = syncOrders(made, { ...made, sales: [sale] }, day).data;
  assert.equal(supplyStock(sold.supplies[0]).quantity, 780);
  assert.equal(readyStock(sold, 'chaveiro'), 7);
  assert.equal(printedHours(sold, printer), 11);

  // Encomenda de 5 com 5 prontas: não desconta filamento e não ocupa a fila.
  const order: Order = { id: 'o', name: 'Chaveiro', productId: 'chaveiro', units: 5, total: 40, status: 'queued', updatedAt: at, payments: [],
    productionPlan: { units: 1, inputs: quote }, readyUnits: 5 };
  assert.deepEqual([...orderStockNeeds(order, sold.supplies)], []);
  assert.equal(minutes(order, sold), 0);
  assert.equal(readyStock({ ...sold, orders: [order] }, 'chaveiro'), 2);
  assert.equal(readyStock({ ...sold, orders: [order] }, 'chaveiro', 'o'), 7);
  // Com 2 prontas de 5, imprime 3.
  assert.deepEqual([...orderStockNeeds({ ...order, readyUnits: 2 }, sold.supplies)], [['branco', 60]]);
  const items = withItems({ ...order, readyUnits: undefined }, [
    { id: 'a', name: 'Chaveiro', units: 5, total: 40, productId: 'chaveiro', productionPlan: { units: 1, inputs: quote }, readyUnits: 4 },
    { id: 'b', name: 'Vaso', units: 1, total: 30, productionPlan: { units: 1, inputs: inputs(60, 50) } }]);
  assert.equal(readyStock({ ...sold, orders: [items] }, 'chaveiro'), 3);
  assert.deepEqual([...orderStockNeeds(items, sold.supplies)], [['branco', 72]]);
  assert.equal(withItems(items, [items.items![0]]).readyUnits, 4);

  // Excluir a produção devolve o filamento.
  const undone = syncOrders(sold, { ...sold, stockRuns: [] }, day).data;
  assert.equal(supplyStock(undone.supplies[0]).quantity, 980);
});

test('contagem de peças prontas acerta o saldo sem dar baixa em materiais ou registrar horas de produção', async () => {
  const { printedHours } = await import('../src/maintenance.ts');
  const branco = roll('branco', 'pla');
  const quote = { ...inputs(60, 20), materials: [{ grams: 20, purge: 0, supplyId: 'branco' }],
    supplies: [{ supplyId: 'argola', name: 'Argola', quantity: 1, basis: 'piece' as const, unitCost: 0.25 }] };
  const product = { id: 'mini-jesus', name: 'Mini Jesus 3,8 cm', channel: 'Venda direta', units: 1, cost: 2, price: 8, fees: 0,
    estimated: false, taxPending: false, date: day, inputs: quote };
  const base: Data = { ...initial(), products: [product], supplies: [branco, { id: 'argola', name: 'Argola',
    purchases: [{ id: 'compra', date: day, quantity: 100, total: 25 }] }] };
  const counted = syncOrders(base, countReadyStock(base, product.id, 38, day, 'contagem'), day).data;
  assert.equal(readyStock(parseData(JSON.parse(JSON.stringify(counted))), product.id), 38);
  assert.deepEqual(counted.supplies, base.supplies);
  assert.deepEqual(counted.stockRuns, []);
  assert.equal(printedHours(counted, base.printers[0]), 0);

  const sale = { id: 's1', name: product.name, units: 5, revenue: 40, cost: 10, fees: 0, date: day,
    productId: product.id, readyUnits: 5 };
  const sold = syncOrders(counted, { ...counted, sales: [sale] }, day).data;
  assert.equal(readyStock(sold, product.id), 33);
  assert.deepEqual(sold.supplies, base.supplies);

  const order: Order = { id: 'reserva', name: product.name, productId: product.id, units: 3, total: 24,
    status: 'ready', updatedAt: at, payments: [], readyUnits: 3, productionPlan: { units: 1, inputs: quote } };
  const reserved = { ...sold, orders: [order] };
  const empty = countReadyStock(reserved, product.id, 0, day, 'zerou');
  assert.equal(empty.readyStockCounts?.at(-1)?.previousQuantity, 30);
  assert.equal(readyStock(empty, product.id), 0);
  assert.equal(readyStock(empty, product.id, order.id), 3);
  assert.equal(readyStock({ ...empty, orders: [] }, product.id), 3);
});

test('reserva peças contadas em encomendas e manda imprimir apenas o que falta', () => {
  const base = initial();
  const productId = 'mini-jesus';
  const counted = countReadyStock(base, productId, 38, day, 'contagem');
  const stock = readyStocks(counted);
  assert.deepEqual(allocateReadyUnits([{ productId, units: 1 }], stock), [1]);
  assert.deepEqual(allocateReadyUnits([{ productId, units: 40 }], stock), [38]);
  assert.deepEqual(allocateReadyUnits([{ productId, units: 40 }, { productId, units: 2, readyUnits: 2 }], stock), [36, 2]);
  assert.deepEqual(allocateReadyUnits([{ productId, units: 5, readyUnits: 0 }], stock), [0]);

  const quote = { ...inputs(60, 20), materials: [{ grams: 20, purge: 0, supplyId: 'branco' }] };
  const approval = (units: number) => {
    const proposal = { id: 'p1', productId, name: 'Mini Jesus 3,8 cm', customer: 'Cliente', units, unitPrice: 8,
      issuedOn: day, validUntil: day, dueDate: day, productionPlan: { units: 1, inputs: quote } };
    return approveProposal({ ...counted, proposals: [proposal] }, proposal.id, 'o1', at)!;
  };
  const smaller = approval(5);
  assert.equal(smaller.orders[0].status, 'ready');
  assert.equal(readyStock(smaller, productId), 33);
  const larger = approval(40);
  assert.equal(larger.orders[0].readyUnits, 38);
  assert.equal(larger.orders[0].status, 'queued');
  assert.equal(readyStock(larger, productId), 0);
  assert.equal(orderPrintMinutes(larger.orders[0], larger), 120);
  assert.deepEqual([...orderStockNeeds(larger.orders[0], [roll('branco', 'pla')])], [['branco', 40]]);
});

test('pedido com várias peças paga a tarifa fixa do canal uma vez, no orçamento e na venda', async () => {
  const { estimateOrderSale } = await import('../src/order-sync.ts');
  const { seedOrderItems } = await import('../src/basket.ts');
  const loja = { id: 'loja', name: 'Loja', fee: 10, fixed: 2, confirmed: true };
  const data: Data = { ...initial(), channels: [...initial().channels, loja] };
  const plan = (channelId: string) => ({ units: 1, inputs: { ...inputs(60, 50), channelId } });
  const seeds = [
    { name: 'Chaveiro', units: 1, unitPrice: 30, productionPlan: plan('direct'), pricing: { ...pricing, rate: { fee: 0, fixed: 0, confirmed: true } } },
    { name: 'Vaso', units: 1, unitPrice: 70, productionPlan: plan('custom:loja'), pricing: { ...pricing, rate: { fee: 10, fixed: 2, confirmed: true } } }];
  // O orçamento usa o canal da última peça calculada para o pedido inteiro.
  const combined = combineSeeds(seeds);
  assert.deepEqual(combined.pricing.rate, { fee: 10, fixed: 2, confirmed: true });
  assert.deepEqual(combined.items?.map(item => item.productionPlan?.inputs.channelId), ['custom:loja', 'custom:loja']);
  // A encomenda e a venda cobram 10% do total + R$ 2 uma vez, e não R$ 2 por peça.
  const order: Order = withItems({ id: 'o', name: 'x', units: 1, total: 100, status: 'delivered', updatedAt: at, payments: [] },
    seedOrderItems(seeds));
  assert.equal(estimateOrderSale(order, data).fees, 12);
});

test('conferência por peça: cada peça guarda a sua e o pedido soma custos com a tarifa fixa uma vez', async () => {
  const { estimateOrderSale } = await import('../src/order-sync.ts');
  const { calculateOrderProfit } = await import('../src/order-profit.ts');
  const { itemOrder } = await import('../src/orders.ts');
  const printer = initial().printers[0];
  const rate = { name: 'Loja', fee: 10, fixed: 2, confirmed: true };
  const review = (units: number, minutes: number, grams: number) =>
    ({ units, printer, energy: 1, rate, inputs: { ...inputs(minutes, grams), channelId: 'custom:loja' } });
  const plan = { units: 1, inputs: inputs(60, 50) };
  const order: Order = withItems({ id: 'o', name: 'x', units: 1, total: 1, status: 'delivered', updatedAt: at, payments: [] }, [
    { id: 'a', name: 'Chaveiro', units: 2, total: 40, productionPlan: plan, profitReview: review(2, 100, 30) },
    { id: 'b', name: 'Vaso', units: 1, total: 60, productionPlan: plan }]);
  assert.equal(parseData(JSON.parse(JSON.stringify({ ...initial(), orders: [order] }))).orders[0].items?.[0].profitReview?.units, 2);
  // A peça conferida usa o próprio tempo; a outra ainda usa a cotação.
  assert.equal(orderPrintMinutes(itemOrder(order, order.items![0]), initial()), 100);
  assert.equal(estimateOrderSale(order, initial()).estimated, true);

  const checked = { ...order, items: order.items!.map(item => item.id === 'b' ? { ...item, profitReview: review(1, 90, 80) } : item) };
  const sale = estimateOrderSale(checked, initial());
  const costs = checked.items.map(item => calculateOrderProfit(item, item.profitReview!).cost);
  assert.equal(sale.estimated, false);
  assert.equal(sale.fees, 12);
  assert.equal(Math.round(sale.cost * 100), Math.round((costs[0] + costs[1]) * 100));
  // Mudar a quantidade da peça pede nova conferência.
  assert.equal(estimateOrderSale({ ...checked, items: checked.items.map(item => item.id === 'a' ? { ...item, units: 3 } : item) },
    initial()).estimated, true);
});

test('fila marca prazo a confirmar quando uma peça do pedido não tem tempo', async () => {
  const { printQueue, piecesWithoutTime } = await import('../src/print-queue.ts');
  const order = withItems({ id: 'o', name: 'x', units: 1, total: 0, status: 'queued', updatedAt: at, payments: [] }, [
    { id: 'a', name: 'Chaveiro', units: 2, total: 20, productionPlan: { units: 1, inputs: inputs(60, 10) } },
    { id: 'b', name: 'Vaso sob medida', units: 1, total: 50 },
    { id: 'c', name: 'Pronta', units: 1, total: 10, readyUnits: 1 }]);
  const data: Data = { ...initial(), orders: [order] };
  assert.deepEqual(piecesWithoutTime(order, data), [1]);
  const queue = printQueue(data, '2026-12-07');
  assert.equal(queue.totalMinutes, 120);
  assert.equal(queue.partial, 1);
  assert.deepEqual(queue.entries.get('o')?.missing, [1]);
  const timed = { ...order, items: order.items!.map(item => item.id === 'b' ? { ...item, productionPlan: { units: 1, inputs: inputs(30, 5) } } : item) };
  assert.equal(printQueue({ ...data, orders: [timed] }, '2026-12-07').partial, 0);
});
