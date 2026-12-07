import type { Data, Order, Product, Sale, Supply, SupplyPurchase, SupplyUsage } from './data';
import { itemOrder, orderItems } from './orders';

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
    if (!count || purchase.date > count.date || (purchase.date === count.date &&
        index >= count.purchaseCount && purchase.includedInCountId !== count.id)) {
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

/** Supplies an order uses, scaled from the quote to the ordered quantity. */
export function orderSupplyNeeds(order: Order) {
  const needs = new Map<string, number>();
  for (const item of orderItems(order)) {
    const piece = itemOrder(order, item);
    const review = piece.profitReview && piece.profitReview.units === piece.units ? piece.profitReview : undefined;
    for (const [id, quantity] of supplyNeeds(review ?? piece.productionPlan, piece.units)) needs.set(id, (needs.get(id) ?? 0) + quantity);
  }
  return needs;
}

export const isFilament = (supply: Pick<Supply, 'filamentType'>) => Boolean(supply.filamentType);
export const supplyUnit = (supply: Pick<Supply, 'filamentType'>) => isFilament(supply) ? 'g' : 'un.';

type Plan = { units: number; inputs: { materials: { grams: number; purge: number }[]; filament?: { type: string } } };

/** Grams of filament to print `units` pieces of a plan, purge included. */
export function planFilamentGrams(plan: Plan | undefined, units: number) {
  if (!plan || plan.units <= 0) return 0;
  const grams = plan.inputs.materials.reduce((total, material) => total + material.grams + material.purge, 0);
  return Math.ceil(grams * units / plan.units - 1e-9);
}

/** The roll a print takes filament from: the one chosen on the order, else the first of the quoted type. */
export function filamentFor(supplies: readonly Supply[], type: string | undefined, chosen?: string) {
  const rolls = supplies.filter(supply => supply.filamentType && !supply.archived);
  return rolls.find(supply => supply.id === chosen) ?? rolls.find(supply => supply.filamentType === (type ?? 'pla'));
}

/** Supplies and filament an order takes out of stock while in production. */
export function orderStockNeeds(order: Order, supplies: readonly Supply[]) {
  const needs = orderSupplyNeeds(order);
  for (const item of orderItems(order)) {
    const piece = itemOrder(order, item);
    const review = piece.profitReview && piece.profitReview.units === piece.units ? piece.profitReview : undefined;
    const plan = review ?? piece.productionPlan;
    const roll = plan && filamentFor(supplies, plan.inputs.filament?.type, order.filamentId);
    const grams = planFilamentGrams(plan, piece.units);
    if (roll && grams > 0) needs.set(roll.id, (needs.get(roll.id) ?? 0) + grams);
  }
  return needs;
}

/** Supplies used to make `units` pieces of a quote planned for `plan.units`; lot supplies scale up by whole lots. */
export function supplyNeeds(plan: { units: number; inputs: { supplies?: SupplyUsage[] } } | undefined, units: number) {
  const needs = new Map<string, number>();
  if (!plan?.inputs.supplies || plan.units <= 0) return needs;
  const scale = units / plan.units;
  for (const use of plan.inputs.supplies) {
    const quantity = use.basis === 'piece' ? use.quantity * units : Math.ceil(use.quantity * scale - 1e-9);
    if (quantity > 0) needs.set(use.supplyId, (needs.get(use.supplyId) ?? 0) + quantity);
  }
  return needs;
}

/** Supplies a manual sale of catalog pieces takes out of stock. */
export function saleSupplyNeeds(sale: Pick<Sale, 'units' | 'productId' | 'orderId' | 'skipSupplies'>, products: readonly Product[],
  supplies: readonly Supply[] = []) {
  if (sale.orderId || sale.skipSupplies || !sale.productId) return new Map<string, number>();
  const product = products.find(item => item.id === sale.productId);
  const plan = product?.inputs ? { units: product.units, inputs: product.inputs } : undefined;
  const needs = supplyNeeds(plan, sale.units);
  const roll = plan && filamentFor(supplies, plan.inputs.filament?.type);
  const grams = planFilamentGrams(plan, sale.units);
  if (roll && grams > 0) needs.set(roll.id, (needs.get(roll.id) ?? 0) + grams);
  return needs;
}

export function orderConsumption(supply: Supply, orderId: string) {
  return (supply.consumptions ?? []).reduce((total, record) => record.orderId === orderId ? total + record.quantity : total, 0);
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
  const uses = (supplies?: SupplyUsage[]) => Boolean(supplies?.some(use => use.supplyId === supplyId));
  return {
    products: data.products.filter(product => uses(product.inputs?.supplies)).length,
    openOrders: data.orders.filter(order => order.status !== 'delivered' && orderItems(order).some(item =>
      uses((itemOrder(order, item).profitReview ?? item.productionPlan)?.inputs.supplies))).length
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
