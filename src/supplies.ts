import type { Supply, SupplyPurchase, SupplyUsage } from './data';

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
  const quantity = supply.purchases.reduce((balance, purchase, index) => {
    if (!count || purchase.date > count.date || (purchase.date === count.date &&
        index >= count.purchaseCount && purchase.includedInCountId !== count.id)) {
      return balance + purchase.quantity;
    }
    return balance;
  }, count?.quantity ?? 0);
  return { quantity, count };
}

export function supplySnapshot(supply: Supply, purchase: SupplyPurchase): SupplyUsage {
  return { supplyId: supply.id, name: supply.name, unitCost: supplyPurchaseUnitCost(purchase), quantity: 1, basis: 'piece' };
}

export function totalSupplyCost(uses: readonly SupplyUsage[], units: number) {
  return uses.reduce((total, { basis, quantity, unitCost }) =>
    total + quantity * unitCost * (basis === 'piece' ? units : 1), 0);
}
