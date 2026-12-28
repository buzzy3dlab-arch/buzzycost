import { initial, parseData, type Data, type Order, type QuoteInputs } from '../src/data.ts';
import { withItems } from '../src/orders.ts';

/**
 * A realistic workshop for the browser checks: one printer (the Creality Hi), long names, many rolls,
 * orders in every stage, a multi-piece order, payments, a failure, sales and expenses.
 */

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
export function sampleData(): Data {
  const base = initial();
  const printer = base.printers[0];
  const colors: [string, string, number, 'pla' | 'petg'][] = [
    ['Amarelo Velvet', '#f2c318', 824, 'pla'], ['Azul Velvet', '#2f66d0', 1000, 'pla'], ['Branco PLA', '#f4f4f4', 620, 'pla'],
    ['Cobre Silk', '#f2741f', 590, 'pla'], ['Marmore', '#8a8a8a', 1000, 'pla'], ['Marrom', '#7b4b2a', 640, 'pla'],
    ['Pele', '#efd2a8', 608, 'pla'], ['Preto PLA', '#111111', 422, 'pla'], ['Preto/Roxo CINTIA Dual Color Silk', '#7b4bd0', 1000, 'pla'],
    ['Rosa', '#ef6aa8', 203, 'pla'], ['Rosa Bebe Velvet', '#f08cc0', 60, 'pla'], ['Verde Velvet', '#2ea04d', 184, 'pla'],
    ['Vermelho Velvet', '#d92b2b', 206, 'pla'], ['PETG Transparente', '#cfe8f0', 900, 'petg'], ['PETG Preto', '#151515', 350, 'petg'],
    ['PETG Laranja Neon', '#ff7a00', 120, 'petg']];
  const supplies: Data['supplies'] = colors.map(([name, color, left, type], index) => ({
    id: `f${index}`, name, color, filamentType: type, rollWeight: 1000, spoolWeight: 200, minimum: 300,
    purchases: [{ id: `p${index}`, date: '2026-11-10', quantity: 1000, total: type === 'pla' ? 130 : 100 }],
    ...(left < 1000 ? { stockCounts: [{ id: `c${index}`, date: '2026-12-07', quantity: left, previousQuantity: 1000, purchaseCount: 1 }] } : {})
  }));
  supplies.push(
    { id: 'argola', name: 'Argola de chaveiro niquelada 25 mm', purchases: [{ id: 'pa', date: '2026-11-01', quantity: 100, total: 18 }], minimum: 30,
      stockCounts: [{ id: 'ca', date: '2026-12-01', quantity: 22, previousQuantity: 100, purchaseCount: 1 }] },
    { id: 'ima', name: 'Ímã de neodímio 10x2', purchases: [{ id: 'pi', date: '2026-11-01', quantity: 50, total: 25 }, { id: 'pi2', date: '2026-12-05', quantity: 50, total: 35 }] },
    { id: 'saquinho', name: 'Saquinho organza', purchases: [{ id: 'ps', date: '2026-10-01', quantity: 200, total: 40 }] });
  const inputs = (minutes: number, grams: number[], extra: Partial<QuoteInputs> = {}): QuoteInputs => ({
    printerId: printer.id, channelId: 'direct', minutes, filament: { type: 'pla', pricePerKg: 130 },
    materials: grams.map((g, i) => ({ grams: g, purge: 0, supplyId: `f${i * 3}` })), labor: 0, packaging: 1.5, finishing: 0, extras: 0, waste: 0,
    mode: 'margin', target: 55, discount: 0, ...extra });
  const names = ['Chaveiro personalizado com nome', 'Vaso geométrico grande', 'Topo de bolo Mickey 3D com nome e idade', 'Organizador de mesa',
    'Luminária lua 15 cm', 'Suporte de celular', 'Porta-retrato', 'Miniatura Jesus Misericordioso 20 cm', 'Cachepot', 'Dado RPG',
    'Placa de porta decorativa para quarto infantil', 'Marcador de página', 'Anjo bicolor', 'Suporte de headset', 'Ímã de geladeira'];
  const products: Data['products'] = names.map((name, i) => ({
    id: `prod${i}`, name, channel: i % 3 === 0 ? 'Nuvemshop' : 'Venda direta', units: i % 4 === 0 ? 10 : 1,
    cost: 8 + i * 3, price: 20 + i * 7.5, fees: 2 + i * 0.3, estimated: false, taxPending: false, date: '2026-11-20',
    inputs: inputs(60 + i * 25, i % 2 ? [40 + i * 5, 12] : [50 + i * 8], i === 0 ? { supplies: [{ supplyId: 'argola', name: 'Argola de chaveiro niquelada 25 mm', unitCost: 0.18, quantity: 1, basis: 'piece' }] }
      : i === 14 ? { supplies: [{ supplyId: 'ima', name: 'Ímã de neodímio 10x2', unitCost: 0.5, quantity: 2, basis: 'piece' }] } : {}),
    ...(i === 4 ? { description: 'Luminária com base de madeira e LED quente, acompanha cabo USB e controle.' } : {})
  }));
  const customers = ['Maria Fernanda de Albuquerque Souza', 'João', 'Ana Paula', 'Escola Municipal Pequeno Príncipe', 'Carlos', 'Beatriz Lima']
    .map((name, i) => ({ id: `cus${i}`, name, ...(i % 2 ? { phone: '(11) 98765-4321' } : {}) }));
  const at = '2026-12-07T10:00:00.000Z';
  const stages: Order['status'][] = ['file', 'queued', 'queued', 'printing', 'printing', 'ready', 'delivered', 'file', 'queued', 'ready'];
  const orders: Order[] = stages.map((status, i) => {
    const p = products[i];
    return { id: `o${i}`, name: p.name, productId: p.id, units: i + 1, total: p.price * (i + 1), status, updatedAt: at,
      customer: customers[i % customers.length].name, dueDate: `2026-12-${String(5 + i * 2).padStart(2, '0')}`,
      productionPlan: { units: p.units, inputs: p.inputs! },
      payments: i % 3 === 0 ? [{ id: `pay${i}`, date: '2026-12-02', amount: 20, method: 'pix' as const }] : [],
      ...(i === 1 ? { notes: 'Cliente pediu acabamento fosco e entrega em mãos no sábado de manhã. Confirmar cor antes de imprimir.', fileLink: 'https://drive.google.com/file/d/abc' } : {}),
      ...(i === 3 ? { failures: [{ id: 'fail1', date: '2026-12-06', rolls: [{ supplyId: 'f0', grams: 30 }], cost: 3.9, minutes: 40, note: 'Descolou da mesa' }] } : {}),
      ...(i === 5 ? { checklist: { file: true, sliced: true, printed: true } } : {}) };
  });
  orders.push(withItems({ id: 'om', name: 'x', units: 1, total: 0, status: 'queued', updatedAt: at, payments: [], customer: customers[3].name, dueDate: '2026-12-18' }, [
    { id: 'i1', name: products[0].name, productId: 'prod0', units: 30, total: 150, productionPlan: { units: 10, inputs: products[0].inputs! } },
    { id: 'i2', name: 'Medalha sob medida', units: 30, total: 240 },
    { id: 'i3', name: products[5].name, productId: 'prod5', units: 2, total: 50, productionPlan: { units: 1, inputs: products[5].inputs! }, readyUnits: 1 }]));
  const sales: Data['sales'] = Array.from({ length: 24 }, (_, i) => ({
    id: `s${i}`, name: names[i % names.length], units: 1 + (i % 3), revenue: 30 + i * 4, cost: i === 4 ? 0 : 10 + i, fees: 2,
    date: `2026-${i < 12 ? '11' : '12'}-${String(1 + (i % 12) * 2).padStart(2, '0')}`, ...(i === 7 ? { estimated: true, orderId: 'o6' } : {}) }));
  const data: Data = { ...base,
    settings: { ...base.settings, laborRate: 25, defaultPackaging: 1.5, taxRate: 6, pixKey: 'buzzy@exemplo.com' },
    printers: [{ ...printer, maintenance: [{ id: 'm1', name: 'Lubrificar eixos', everyHours: 50, doneAtHours: 0 }, { id: 'm2', name: 'Trocar bico', everyHours: 300, doneAtHours: 0 }] }],
    channels: [...base.channels, { id: 'shopee', name: 'Shopee', fee: 20, fixed: 4, confirmed: true }, { id: 'feira', name: 'Feira de artesanato do bairro', fee: 0, fixed: 0, confirmed: false }],
    products, supplies, customers, orders, sales,
    proposals: [{ id: 'pr1', name: 'Kit lembrancinhas de aniversário', customer: customers[0].name, units: 50, unitPrice: 6.5, issuedOn: '2026-12-01', validUntil: '2026-12-10', dueDate: '2026-12-20', number: 12 },
      // Dated from today so it stays waiting for an answer whenever the checks run.
      { id: 'pr3', name: 'Vaso espiral', customer: customers[2].name, units: 2, unitPrice: 45, issuedOn: daysFromNow(-1), validUntil: daysFromNow(20),
        dueDate: daysFromNow(30), number: 13 },
      { id: 'pr2', name: 'Troféus campeonato', customer: customers[3].name, units: 12, unitPrice: 35, issuedOn: '2026-11-15', validUntil: '2026-11-25', dueDate: '2026-12-01', number: 11 }],
    expenses: [{ id: 'e1', name: 'MEI / DAS', amount: 75.9, date: '2026-01-20', monthly: true }, { id: 'e2', name: 'Internet', amount: 120, date: '2026-03-10', monthly: true },
      { id: 'e3', name: 'Bico 0.4 reposição', amount: 45, date: '2026-12-03' }],
    stockRuns: [{ id: 'run1', productId: 'prod1', name: products[1].name, units: 3, date: '2026-12-04' }],
    market: [
      { id: 'mk1', name: 'Chaveiro personalizado com nome', stage: 'selling', createdOn: '2026-11-20', productId: 'prod0', channelId: 'custom:shopee', demand: 'high',
        competitors: 340, trend: 12, ease: 'easy', checkedOn: daysFromNow(-3), license: 'own',
        prices: [{ id: 'mp1', date: daysFromNow(-20), source: 'shopee', seller: 'Loja de Presentes Criativos', price: 24.9 },
          { id: 'mp2', date: daysFromNow(-2), source: 'shopee', seller: 'Loja de Presentes Criativos', price: 19.9, link: 'https://shopee.com.br/exemplo' },
          { id: 'mp3', date: daysFromNow(-2), source: 'mercadolivre', price: 27.5 }] },
      { id: 'mk2', name: 'Organizador de baterias para ferramentas de várias marcas', stage: 'watching', createdOn: '2026-12-01', channelId: 'direct',
        estimate: { grams: 90, minutes: 160 }, demand: 'very-high', competitors: 25, trend: 38, ease: 'easy', checkedOn: daysFromNow(-1), license: 'commercial',
        modelLink: 'https://makerworld.com/exemplo', notes: 'Conferir medida da bateria de 20 V antes de imprimir.',
        prices: [{ id: 'mp4', date: daysFromNow(-1), source: 'mercadolivre', seller: 'Oficina 3D', price: 59.9 }] },
      { id: 'mk3', name: 'Miniatura religiosa', stage: 'testing', createdOn: '2026-12-01', productId: 'prod7', channelId: 'nuvemshop', demand: 'medium',
        ease: 'hard', license: 'personal', season: 'easter', prices: [{ id: 'mp5', date: daysFromNow(-60), source: 'elo7', price: 49.9 }] },
      { id: 'mk4', name: 'Case para tatuadores', stage: 'watching', createdOn: '2026-12-01', channelId: 'direct', license: 'unknown', prices: [] }]
  };
  return parseData(JSON.parse(JSON.stringify(data)));
}

/** The sample as a backup file, the way Configurações › Restaurar backup reads it. */
export const sampleBackup = () => JSON.stringify({ format: 'buzzy-cost-backup', version: 1, data: sampleData(), photos: {} });
