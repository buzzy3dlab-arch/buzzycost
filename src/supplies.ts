import type { Order, Supply, SupplyPurchase, SupplyUsage } from './data';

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
export function orderSupplyNeeds(order: Pick<Order, 'units' | 'productionPlan' | 'profitReview'>) {
  const review = order.profitReview && order.profitReview.units === order.units ? order.profitReview : undefined;
  const plan = review ?? order.productionPlan;
  const needs = new Map<string, number>();
  if (!plan?.inputs.supplies) return needs;
  const scale = order.units / plan.units;
  for (const use of plan.inputs.supplies) {
    const quantity = use.basis === 'piece' ? use.quantity * order.units : Math.ceil(use.quantity * scale - 1e-9);
    if (quantity > 0) needs.set(use.supplyId, (needs.get(use.supplyId) ?? 0) + quantity);
  }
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
