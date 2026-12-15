import type { Data, Order, Product, QuoteInputs, Sale, Supply, SupplyPurchase, SupplyUsage } from './data';
import { FILAMENT_PRICE_PER_KG, filamentPresetPrices, filamentTypes, MAX_FILAMENT_PRICE_PER_KG } from './catalog';
import { itemOrder, orderItems, printUnits } from './orders';

export const supplyBases = ['piece', 'lot'] as const;
export const supplyBasesLabels = { piece: 'Por peça', lot: 'Por lote' };
export const maxSuppliesPerQuote = 32;
export const maxSupplyQuantity = 1_000_000;
export const maxSupplyStock = 10_000_000_000;

export const supplyUnitMoney = new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 6
}).format;

export function latestSupplyPurchase(supply: Supply) {
  return supply.purchases.reduce<SupplyPurchase | undefined>((latest, purchase) =>
    !latest || purchase.date >= latest.date ? purchase : latest, undefined);
}

export function supplyPurchaseUnitCost(purchase: SupplyPurchase) {
  return purchase.total / purchase.quantity;
}

export function supplyStock(supply: Supply) {
  const count = supply.stockCounts?.at(-1);
  const bought = supply.purchases.reduce((balance, purchase, index) => {
    if (!count || purchase.date > count.date || (index >= count.purchaseCount && (purchase.date === count.date
      ? purchase.includedInCountId !== count.id : purchase.addedAfterCountId === count.id))) {
      return balance + purchase.quantity;
    }
    return balance;
  }, count?.quantity ?? 0);
  // Consumption is append-only: a count covers every record registered before it.
  const consumed = (supply.consumptions ?? []).slice(count?.consumptionCount ?? 0)
    .reduce((total, record) => total + record.quantity, 0);
  return { quantity: bought - consumed, count };
}

export function supplyRunningLow(supply: Supply) {
  if (supply.archived) return false;
  const { quantity } = supplyStock(supply);
  return quantity < 0 || (supply.minimum !== undefined && quantity <= supply.minimum);
}

/** Units to buy to get back above the minimum, or to cover a negative balance. */
export function supplyShoppingList(supplies: readonly Supply[]) {
  return supplies.filter(supplyRunningLow).map(supply => {
    const { quantity } = supplyStock(supply);
    const target = Math.max(supply.minimum ?? 0, 0) * 2 || 1;
    return { supply, quantity, missing: Math.max(1, target - quantity) };
  });
}

/** Supplies to warn about when the app opens: everything running low, unless all of it was already dismissed. */
export function lowStockAlert(supplies: readonly Supply[], seen: readonly string[] = []) {
  const items = supplyShoppingList(supplies)
    .map(({ supply, quantity }) => ({ supply, quantity, unit: supplyUnit(supply) }))
    .sort((a, b) => Number(a.quantity > 0) - Number(b.quantity > 0));
  return items.some(({ supply }) => !seen.includes(supply.id)) ? { items } : null;
}

export const isFilament = (supply: Pick<Supply, 'filamentType'>) => Boolean(supply.filamentType);

/** The words of a filament name that tell the color apart: no type (PLA, PETG), case, accents or word order. */
const plainName = (name: string) => name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
function colorWords(name: string) {
  return plainName(name).split(/[^a-z0-9+]+/)
    .filter(word => word && !['pla', 'petg', 'filamento', 'de', 'do', 'da'].includes(word)).sort().join(' ');
}

/**
 * A filament already registered that a new one would repeat: the same name, or the same color words and type
 * ("PLA Branco" and "Branco PLA"). Lets the form offer to register the purchase on it instead.
 */
export function sameFilament(supplies: readonly Supply[], name: string, type: string) {
  const rolls = supplies.filter(isFilament);
  const key = colorWords(name);
  const exact = rolls.find(supply => plainName(supply.name) === plainName(name));
  if (exact) return { supply: exact, exact: true };
  const similar = key ? rolls.find(supply => supply.filamentType === type && colorWords(supply.name) === key) : undefined;
  return similar ? { supply: similar, exact: false } : null;
}
export const supplyUnit = (supply: Pick<Supply, 'filamentType'>) => isFilament(supply) ? 'g' : 'un.';

export const DEFAULT_ROLL_WEIGHT = 1000;
export const DEFAULT_SPOOL_WEIGHT = 200;
export const DEFAULT_FILAMENT_MINIMUM = 300;
export const rollWeight = (supply: Pick<Supply, 'rollWeight'>) => supply.rollWeight ?? DEFAULT_ROLL_WEIGHT;

/** Filament on the scale: what the rolls weigh minus their empty spools. */
export function filamentOnScale(scale: number, spool: number, rolls = 1) {
  return Math.max(0, Math.round(scale - spool * rolls));
}

/** Filament on rolls weighed one by one, each capped at a full roll, and their total. */
export function filamentOnRolls(scales: readonly number[], spool: number, fullWeight = Infinity) {
  const each = scales.map(scale => Math.min(filamentOnScale(scale, spool), fullWeight));
  return { each, total: each.reduce((total, value) => total + value, 0) };
}

/** Rolls registered while already in use: `rolls` bought full on `bought`, weighed today with `left` grams in all. */
export function rollInUse(supply: Supply, { bought, weighed, fullWeight, price, left, note, rolls = 1 }: {
  bought: string; weighed: string; fullWeight: number; price: number; left: number; note?: string; rolls?: number;
}): Supply {
  const boughtGrams = fullWeight * rolls;
  const purchase: SupplyPurchase = { id: crypto.randomUUID(), date: bought, quantity: boughtGrams, total: Math.round(price * rolls * 100) / 100 };
  const counted = Math.min(left, boughtGrams);
  return { ...supply, purchases: [purchase], ...(counted < boughtGrams ? { stockCounts: [{
    id: crypto.randomUUID(), date: weighed, quantity: counted, previousQuantity: boughtGrams, purchaseCount: 1, consumptionCount: 0, note
  }] } : {}) };
}

/** A purchase read as whole rolls of `size` grams, to show and fix it per roll. */
export function purchaseAsRolls(purchase: Pick<SupplyPurchase, 'quantity' | 'total'>, size: number) {
  const rolls = Math.max(1, Math.round(purchase.quantity / Math.max(1, size)));
  return { rolls, weight: Math.round(purchase.quantity / rolls), price: Math.round(purchase.total / rolls * 100) / 100 };
}

/** Corrects the quantity, value and date of one purchase; the stock follows unless a count already covered it. */
export function fixPurchase(supply: Supply, purchaseId: string, values: Pick<SupplyPurchase, 'quantity' | 'total' | 'date'>): Supply {
  return { ...supply, purchases: supply.purchases.map(purchase => purchase.id === purchaseId
    ? { ...purchase, quantity: values.quantity, total: Math.round(values.total * 100) / 100, date: values.date } : purchase) };
}

/** How full a filament line is, in rolls of its usual size. */
export function rollLevel(supply: Supply) {
  const grams = supplyStock(supply).quantity;
  const rolls = Math.max(0, grams) / rollWeight(supply);
  return { grams, rolls, fill: Math.min(1, rolls) };
}

/** Filaments grouped by type (PLA, PETG, other), each sorted by name, with grams in stock and how many run low. */
export function filamentGroups(supplies: readonly Supply[]) {
  return filamentTypes.flatMap(type => {
    const items = supplies.filter(supply => supply.filamentType === type)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true }));
    if (!items.length) return [];
    return [{ type, items, grams: items.reduce((total, supply) => total + Math.max(0, supplyStock(supply).quantity), 0),
      low: items.filter(supplyRunningLow).length }];
  });
}

/** Filament in stock across the active rolls, and what it cost. */
export function filamentSummary(supplies: readonly Supply[]) {
  return supplies.filter(supply => isFilament(supply) && !supply.archived).reduce((total, supply) => {
    const grams = Math.max(0, supplyStock(supply).quantity);
    const latest = latestSupplyPurchase(supply);
    return { grams: total.grams + grams, value: total.value + (latest ? grams * supplyPurchaseUnitCost(latest) : 0), lines: total.lines + 1 };
  }, { grams: 0, value: 0, lines: 0 });
}

type Material = { grams: number; purge: number; supplyId?: string };
type Plan = { units: number; inputs: { materials: Material[]; filament?: { type: string } } };

/** Chosen on an order or a sale to print without taking filament out of stock. */
export const NO_FILAMENT = 'none';

/** Grams of filament to print `units` pieces of a plan, purge included. */
export function planFilamentGrams(plan: Plan | undefined, units: number) {
  if (!plan || plan.units <= 0) return 0;
  const grams = plan.inputs.materials.reduce((total, material) => total + material.grams + material.purge, 0);
  return Math.ceil(grams * units / plan.units - 1e-9);
}

const activeRolls = (supplies: readonly Supply[]) => supplies.filter(supply => supply.filamentType && !supply.archived);

/** The roll a print takes filament from: the one chosen, else the only active roll of the quoted type. */
export function filamentFor(supplies: readonly Supply[], type: string | undefined, chosen?: string) {
  const rolls = activeRolls(supplies);
  const picked = chosen ? rolls.find(supply => supply.id === chosen) : undefined;
  if (picked) return picked;
  // With several colors of the same type, guessing would take filament from the wrong roll: wait for a choice.
  const sameType = rolls.filter(supply => supply.filamentType === (type ?? 'pla'));
  return sameType.length === 1 ? sameType[0] : undefined;
}

/** Cost per kg of a roll from its last purchase, to price a quote with what the filament really cost. */
export function rollPricePerKg(supply: Supply) {
  const purchase = latestSupplyPurchase(supply);
  if (!purchase) return undefined;
  const price = Math.round(supplyPurchaseUnitCost(purchase) * 100_000) / 100;
  return price >= 0.01 ? price : undefined;
}

/** Cost per kg a quote uses for a roll: its last purchase, else the preset of its type. */
export function rollQuotePrice(roll: Supply) {
  return Math.min(MAX_FILAMENT_PRICE_PER_KG, rollPricePerKg(roll) ??
    (roll.filamentType && roll.filamentType !== 'other' ? filamentPresetPrices[roll.filamentType] : FILAMENT_PRICE_PER_KG));
}

/** A saved quote with each color priced by what its roll costs today; a price typed in the quote stays as typed. */
export function withCurrentRollPrices(inputs: QuoteInputs, supplies: readonly Supply[]): QuoteInputs {
  if (!inputs.materials.some(material => material.supplyId)) return inputs;
  const rollOf = (id?: string) => id ? supplies.find(supply => supply.id === id && supply.filamentType) : undefined;
  const main = inputs.materials[0]?.manualPrice ? undefined : rollOf(inputs.materials[0]?.supplyId);
  return { ...inputs,
    filament: main?.filamentType ? { type: inputs.filament?.type ?? main.filamentType, pricePerKg: rollQuotePrice(main) } : inputs.filament,
    materials: inputs.materials.map((material, index) => {
      const roll = index > 0 && !material.manualPrice ? rollOf(material.supplyId) : undefined;
      return roll ? { ...material, pricePerKg: rollQuotePrice(roll) } : material;
    }) };
}

/** Supplies of a quote priced at their last purchase: what it costs to buy them again today. */
export function withCurrentSupplyCosts(inputs: QuoteInputs, supplies: readonly Supply[]): QuoteInputs {
  if (!inputs.supplies?.length) return inputs;
  return { ...inputs, supplies: inputs.supplies.map(use => {
    const supply = supplies.find(item => item.id === use.supplyId);
    const purchase = supply && latestSupplyPurchase(supply);
    return purchase ? { ...use, unitCost: supplyPurchaseUnitCost(purchase) } : use;
  }) };
}

/** A quote at the replacement cost of its rolls and supplies. */
export const withCurrentCosts = (inputs: QuoteInputs, supplies: readonly Supply[]) =>
  withCurrentSupplyCosts(withCurrentRollPrices(inputs, supplies), supplies);

/** What costs more now than when a catalog piece was quoted: rolls per kg and supplies per unit. */
export function costRises(product: Pick<Product, 'inputs'>, supplies: readonly Supply[]) {
  const rises: { id: string; name: string; from: number; to: number; unit: 'kg' | 'un.' }[] =
    filamentPriceRises(product, supplies).map(({ roll, from, to }) => ({ id: roll.id, name: roll.name, from, to, unit: 'kg' }));
  for (const use of product.inputs?.supplies ?? []) {
    const supply = supplies.find(item => item.id === use.supplyId);
    const purchase = supply && latestSupplyPurchase(supply);
    if (!supply || !purchase) continue;
    const to = supplyPurchaseUnitCost(purchase);
    if (to - use.unitCost >= 0.005) rises.push({ id: supply.id, name: supply.name, from: use.unitCost, to, unit: 'un.' });
  }
  return rises;
}

/** Rolls of a catalog piece that cost more per kg now than when it was quoted. */
export function filamentPriceRises(product: Pick<Product, 'inputs'>, supplies: readonly Supply[]) {
  const inputs = product.inputs;
  if (!inputs) return [];
  const rises: { roll: Supply; from: number; to: number }[] = [];
  inputs.materials.forEach((material, index) => {
    const roll = material.supplyId ? supplies.find(supply => supply.id === material.supplyId && supply.filamentType) : undefined;
    const from = index === 0 ? inputs.filament?.pricePerKg : material.pricePerKg;
    // A typed price (a sale) is the user's choice, not a price that went up.
    if (material.manualPrice) return;
    if (!roll || from === undefined || rises.some(rise => rise.roll.id === roll.id)) return;
    const to = rollQuotePrice(roll);
    if (to - from >= 0.01) rises.push({ roll, from, to });
  });
  return rises;
}

/**
 * The roll of the main color: the one chosen on the order or sale, else the roll saved with the quote,
 * else the only roll of the quoted type.
 */
export function planMainRoll(plan: Plan | undefined, supplies: readonly Supply[], chosen?: string) {
  if (!plan || chosen === NO_FILAMENT) return undefined;
  // A roll chosen on the order still counts once archived: the pieces were printed with it.
  const picked = chosen && supplies.find(supply => supply.id === chosen && supply.filamentType);
  if (picked) return picked;
  const saved = activeRolls(supplies).find(supply => supply.id === plan.inputs.materials[0]?.supplyId);
  if (saved) return saved;
  return filamentFor(supplies, plan.inputs.filament?.type);
}

/**
 * Grams of each roll to print `units` pieces. Colors saved with their own roll take from it;
 * the main color and colors without a roll take from the main roll. `unassigned` is what no roll covers yet.
 */
export function planFilamentRolls(plan: Plan | undefined, units: number, supplies: readonly Supply[], chosen?: string) {
  const rolls = new Map<string, number>();
  let unassigned = 0;
  if (!plan || plan.units <= 0 || chosen === NO_FILAMENT) return { rolls, unassigned };
  const active = new Set(activeRolls(supplies).map(supply => supply.id));
  const main = planMainRoll(plan, supplies, chosen)?.id;
  const raw = new Map<string, number>();
  plan.inputs.materials.forEach((material, index) => {
    const own = index > 0 && material.supplyId && active.has(material.supplyId) ? material.supplyId : undefined;
    const roll = own ?? main;
    const grams = (material.grams + material.purge) * units / plan.units;
    if (grams <= 0) return;
    if (roll) raw.set(roll, (raw.get(roll) ?? 0) + grams);
    else unassigned += grams;
  });
  for (const [id, grams] of raw) rolls.set(id, Math.ceil(grams - 1e-9));
  return { rolls, unassigned: Math.ceil(unassigned - 1e-9) };
}

/** Active rolls to choose from: those of the quoted type first, then the others. */
export function rollChoices(supplies: readonly Supply[], type: string | undefined) {
  const rolls = activeRolls(supplies);
  const sameType = (supply: Supply) => supply.filamentType === (type ?? 'pla');
  const byName = (a: Supply, b: Supply) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true });
  return { sameType: rolls.filter(sameType).sort(byName), others: rolls.filter(supply => !sameType(supply)).sort(byName) };
}

type StockPlan = Plan & { inputs: { supplies?: SupplyUsage[] } };

/**
 * The plan an order piece is produced with: the profit check when it matches the quantity, else the quote.
 * A profit check keeps one total weight, so it takes the colors and rolls of the quote in the same proportion.
 */
function piecePlan(piece: Pick<Order, 'units' | 'profitReview' | 'productionPlan'>): StockPlan | undefined {
  const review = piece.profitReview?.units === piece.units ? piece.profitReview : undefined;
  const quote = piece.productionPlan;
  if (!review) return quote;
  const perUnit = (plan: Plan) => plan.inputs.materials.reduce((total, item) => total + item.grams + item.purge, 0) / plan.units;
  if (!quote || review.inputs.materials.some(item => item.supplyId) || !quote.inputs.materials.some(item => item.supplyId) ||
      perUnit(quote) <= 0) return review;
  const scale = perUnit(review) / perUnit(quote) / quote.units;
  return { units: 1, inputs: { ...review.inputs, materials: quote.inputs.materials.map(item =>
    ({ supplyId: item.supplyId, grams: (item.grams + item.purge) * scale, purge: 0 })) } };
}

/** The quoted filament type and grams of an order that prints filament no roll covers yet, to ask which roll. */
export function rollToChoose(order: Order, supplies: readonly Supply[]) {
  let type: string | undefined;
  let grams = 0;
  for (const item of orderItems(order)) {
    const piece = itemOrder(order, item);
    const plan = piecePlan(piece);
    const { unassigned } = planFilamentRolls(plan, printUnits(piece), supplies, order.filamentId);
    if (unassigned > 0) {
      type ??= plan?.inputs.filament?.type;
      grams += unassigned;
    }
  }
  if (!grams) return null;
  const { sameType, others } = rollChoices(supplies, type);
  return sameType.length + others.length ? { type: type ?? 'pla', grams } : null;
}

/** Adds the supplies and the filament grams of `units` pieces of a plan to `needs`. */
function addPlanNeeds(needs: Map<string, number>, supplies: readonly Supply[], plan: StockPlan | undefined, units: number, chosenRoll?: string) {
  for (const [id, quantity] of supplyNeeds(plan, units)) needs.set(id, (needs.get(id) ?? 0) + quantity);
  for (const [id, grams] of planFilamentRolls(plan, units, supplies, chosenRoll).rolls) needs.set(id, (needs.get(id) ?? 0) + grams);
  return needs;
}

/** Supplies and filament an order takes out of stock while in production. */
export function orderStockNeeds(order: Order, supplies: readonly Supply[]) {
  const needs = new Map<string, number>();
  for (const item of orderItems(order)) {
    const piece = itemOrder(order, item);
    addPlanNeeds(needs, supplies, piecePlan(piece), printUnits(piece), order.filamentId);
  }
  return needs;
}

/** The filament rolls an order prints with, as its stock needs resolve them. */
export function orderRolls(order: Order, supplies: readonly Supply[]) {
  const needs = orderStockNeeds(order, supplies);
  return supplies.filter(supply => supply.filamentType && needs.has(supply.id));
}

/** Supplies the orders still waiting to print will take, in the unit of each supply. */
export function reservedSupplies(orders: readonly Order[], supplies: readonly Supply[]) {
  const reserved = new Map<string, number>();
  for (const order of orders) {
    if (order.status !== 'file' && order.status !== 'queued') continue;
    for (const [id, quantity] of orderStockNeeds(order, supplies)) reserved.set(id, (reserved.get(id) ?? 0) + quantity);
  }
  return reserved;
}

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T12:00:00Z`) / 86_400_000);

/**
 * How fast a supply goes: what left it in the last 30 days (or since the first use, at least a week),
 * and for how many days what is not reserved lasts at that pace. Null without recent use.
 */
export function supplyForecast(supply: Supply, day: string, reserved = 0) {
  const today = dayNumber(day);
  const recent = (supply.consumptions ?? []).filter(record => today - dayNumber(record.date) < 30 && dayNumber(record.date) <= today);
  const used = recent.reduce((total, record) => total + record.quantity, 0);
  if (used <= 0) return null;
  const first = Math.min(...(supply.consumptions ?? []).map(record => dayNumber(record.date)));
  const perDay = used / Math.min(30, Math.max(7, today - first + 1));
  const free = supplyStock(supply).quantity - reserved;
  return { perDay, free, days: free <= 0 ? 0 : Math.floor(free / perDay) };
}

/** Supplies not yet below the minimum that will be soon: what is reserved for the queue takes them there, or they last a week or less. */
export function supplyRunningOut(supplies: readonly Supply[], day: string, reserved: ReadonlyMap<string, number>) {
  return supplies.filter(supply => !supply.archived && !supplyRunningLow(supply)).flatMap(supply => {
    const held = reserved.get(supply.id) ?? 0;
    const forecast = supplyForecast(supply, day, held);
    const free = supplyStock(supply).quantity - held;
    const short = held > 0 && (free < 0 || (supply.minimum !== undefined && free <= supply.minimum));
    if (!short && !(forecast && forecast.days <= 7)) return [];
    const target = Math.max(supply.minimum ?? 0, 0) * 2 || 1;
    return [{ supply, free, reserved: held, days: forecast?.days, missing: Math.max(1, target - free) }];
  });
}

/** Supplies used to make `units` pieces of a quote planned for `plan.units`; lot supplies scale up by whole lots. */
function supplyNeeds(plan: { units: number; inputs: { supplies?: SupplyUsage[] } } | undefined, units: number) {
  const needs = new Map<string, number>();
  if (!plan?.inputs.supplies || plan.units <= 0) return needs;
  const scale = units / plan.units;
  for (const use of plan.inputs.supplies) {
    const quantity = use.basis === 'piece' ? use.quantity * units : Math.ceil(use.quantity * scale - 1e-9);
    if (quantity > 0) needs.set(use.supplyId, (needs.get(use.supplyId) ?? 0) + quantity);
  }
  return needs;
}

/** Supplies a manual sale of catalog pieces takes out of stock; pieces taken from the ready stock were already counted. */
export function saleSupplyNeeds(sale: Pick<Sale, 'units' | 'productId' | 'orderId' | 'skipSupplies' | 'filamentId' | 'readyUnits'>,
  products: readonly Product[], supplies: readonly Supply[] = []) {
  if (sale.orderId || sale.skipSupplies || !sale.productId) return new Map<string, number>();
  return productNeeds(sale.productId, printUnits(sale), products, supplies, sale.filamentId);
}

/** Supplies and filament to print `units` pieces of a catalog product. */
export function productNeeds(productId: string, units: number, products: readonly Product[], supplies: readonly Supply[], filamentId?: string) {
  const product = products.find(item => item.id === productId);
  const plan = product?.inputs ? { units: product.units, inputs: product.inputs } : undefined;
  return units > 0 ? addPlanNeeds(new Map(), supplies, plan, units, filamentId) : new Map<string, number>();
}

/**
 * Ready pieces of a catalog product: those printed for stock minus those used by manual sales and orders.
 * `exceptOrder` leaves out what an order being edited takes.
 */
type ReadyStockData = Pick<Data, 'stockRuns' | 'readyStockCounts' | 'sales' | 'orders'>;

export function readyStock(data: ReadyStockData, productId: string, exceptOrder?: string) {
  return readyStocks(data, exceptOrder).get(productId) ?? 0;
}

/** Ready pieces of every catalog product that has had any. */
export function readyStocks(data: ReadyStockData, exceptOrder?: string) {
  const ready = new Map<string, number>();
  const add = (productId: string | undefined, units: number) => {
    if (productId && units) ready.set(productId, (ready.get(productId) ?? 0) + units);
  };
  for (const run of data.stockRuns ?? []) add(run.productId, run.units);
  for (const count of data.readyStockCounts ?? []) add(count.productId, count.quantity - count.previousQuantity);
  for (const sale of data.sales) if (!sale.orderId) add(sale.productId, -(sale.readyUnits ?? 0));
  for (const order of data.orders) {
    if (order.id !== exceptOrder) for (const item of orderItems(order)) add(item.productId, -(item.readyUnits ?? 0));
  }
  return ready;
}

/** Saves only the difference so existing reservations and future movements keep their effects. */
export function countReadyStock(data: Data, productId: string, quantity: number, date: string, id: string): Data {
  const count = { id, productId, date, quantity, previousQuantity: readyStock(data, productId) };
  return { ...data, readyStockCounts: [...(data.readyStockCounts ?? []), count] };
}

/** Respects quantities entered by the user, then fills the remaining lines from the available stock. */
export function allocateReadyUnits(items: readonly { productId?: string; units: number; readyUnits?: number }[],
  stock: ReadonlyMap<string, number>) {
  const remaining = new Map(stock);
  const quantities = items.map(({ productId, units, readyUnits }) => {
    if (!productId) return 0;
    if (readyUnits === undefined) return undefined;
    const quantity = Math.min(units, readyUnits);
    remaining.set(productId, (remaining.get(productId) ?? 0) - quantity);
    return quantity;
  });
  return items.map(({ productId, units }, index) => {
    const manual = quantities[index];
    if (manual !== undefined || !productId) return manual ?? 0;
    const available = Math.max(0, remaining.get(productId) ?? 0);
    const quantity = Math.min(available, units);
    remaining.set(productId, available - quantity);
    return quantity;
  });
}

/** What an order's production took from a supply so far; `failure` counts the filament lost in failed prints instead. */
export function orderConsumption(supply: Supply, orderId: string, failure = false) {
  return (supply.consumptions ?? []).reduce((total, record) =>
    record.orderId === orderId && Boolean(record.failure) === failure ? total + record.quantity : total, 0);
}

/** Grams of each roll lost in the failed prints of an order. */
export function failureNeeds(order: Pick<Order, 'failures'>) {
  const needs = new Map<string, number>();
  for (const failure of order.failures ?? []) {
    for (const { supplyId, grams } of failure.rolls) needs.set(supplyId, (needs.get(supplyId) ?? 0) + grams);
  }
  return needs;
}

/** Filament cost of losing `grams` of a roll, at its last purchase. */
export function filamentCost(supply: Supply, grams: number) {
  const purchase = latestSupplyPurchase(supply);
  return purchase ? Math.round(supplyPurchaseUnitCost(purchase) * grams * 100) / 100 : 0;
}

/** Failed prints of an order: how many, grams lost and their cost. */
export function orderFailures(order: Pick<Order, 'failures'>) {
  const failures = order.failures ?? [];
  return { count: failures.length,
    grams: failures.reduce((total, failure) => total + failure.rolls.reduce((sum, roll) => sum + roll.grams, 0), 0),
    cost: Math.round(failures.reduce((total, failure) => total + failure.cost, 0) * 100) / 100 };
}

export function supplySnapshot(supply: Supply, purchase: SupplyPurchase): SupplyUsage {
  return { supplyId: supply.id, name: supply.name, unitCost: supplyPurchaseUnitCost(purchase), quantity: 1, basis: 'piece' };
}

export function totalSupplyCost(uses: readonly SupplyUsage[], units: number) {
  return uses.reduce((total, { basis, quantity, unitCost }) =>
    total + quantity * unitCost * (basis === 'piece' ? units : 1), 0);
}

/** Where a supply is in use, to explain what deleting it means. */
export function supplyReferences(data: Pick<Data, 'products' | 'orders'>, supplyId: string) {
  // A filament is used as the roll of a color in a quote, or as the roll chosen on an order.
  const uses = (inputs?: { supplies?: SupplyUsage[]; materials?: { supplyId?: string }[] }) =>
    Boolean(inputs?.supplies?.some(use => use.supplyId === supplyId) || inputs?.materials?.some(material => material.supplyId === supplyId));
  return {
    products: data.products.filter(product => uses(product.inputs)).length,
    openOrders: data.orders.filter(order => order.status !== 'delivered' && (order.filamentId === supplyId || orderItems(order).some(item =>
      uses((itemOrder(order, item).profitReview ?? item.productionPlan)?.inputs)))).length
  };
}

/** A purchase can be deleted only while no stock count covers it, so counts keep matching their purchases. */
export function canDeletePurchase(supply: Supply, purchaseId: string) {
  const index = supply.purchases.findIndex(purchase => purchase.id === purchaseId);
  const count = supply.stockCounts?.at(-1);
  return index >= 0 && (!count || index >= count.purchaseCount);
}

export function deletePurchase(supply: Supply, purchaseId: string): Supply {
  if (!canDeletePurchase(supply, purchaseId)) throw new Error('Esta compra já entrou numa contagem de estoque. Corrija os valores em vez de excluir.');
  return { ...supply, purchases: supply.purchases.filter(purchase => purchase.id !== purchaseId) };
}
