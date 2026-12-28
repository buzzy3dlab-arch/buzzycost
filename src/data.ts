import * as z from 'zod/mini';
import { DEFAULT_MARGIN, FILAMENT_PRICE_PER_KG, filamentTypes, MAX_FILAMENT_PRICE_PER_KG } from './catalog';
import { instagramUsername } from './customers';
import { marketDemands, marketEases, marketLicenses, marketSeasons, marketSources, marketStages } from './market-options';
import { nuvemshopPlans } from './nuvemshop';
import { orderStages, paymentMethodIds } from './orders';
import { maxSuppliesPerQuote, maxSupplyQuantity, maxSupplyStock, supplyBases } from './supplies';

const text = z.string().check(z.maxLength(160), z.refine(value => Boolean(value.trim())));
const amount = z.number().check(z.gte(0), z.lte(1e12));
const units = z.int().check(z.gte(1), z.lte(1_000_000));
const date = z.iso.date();
const profile = z.enum(['Pessoa física', 'Pessoa jurídica']);
const maintenanceTask = z.object({ id: text, name: text, everyHours: amount.check(z.positive(), z.lte(100_000)),
  doneAtHours: amount, doneOn: z.optional(z.iso.date()) });
const printer = z.object({ id: text, name: text, price: amount, watts: amount, life: amount.check(z.positive()), estimated: z.boolean(), archived: z.optional(z.boolean()),
  /** Hours printed before the app started counting. */
  hourOffset: z.optional(amount.check(z.lte(1_000_000))),
  maintenance: z.optional(z.array(maintenanceTask).check(z.maxLength(20),
    z.refine(list => new Set(list.map(item => item.id)).size === list.length))) });
const filament = z.object({ id: text, name: text, price: amount, color: z.string().check(z.regex(/^#[0-9a-f]{6}$/i)) });
const channel = z.object({ id: text, name: text, fee: amount.check(z.lt(100)), fixed: amount, confirmed: z.boolean(), archived: z.optional(z.boolean()) });
const nuvemshop = z.object({ plan: z.enum(nuvemshopPlans),
  days: z.union([z.literal(30), z.literal(14), z.literal(2)]), confirmed: z.boolean() });

const quoteShop = z.object({ profile: nuvemshop,
  payment: z.enum(['card', 'pix', 'boleto', 'external']),
  additional: amount.check(z.lt(100)), fixed: amount, externalConfirmed: z.boolean(), customProfile: z.optional(z.boolean()) })
  .check(z.refine(value => value.payment !== 'external' || value.profile.plan !== 'comeco'));

export const supplyUsageDraftSchema = z.object({
  supplyId: text, name: text, unitCost: amount, basis: z.enum(supplyBases),
  quantity: z.int().check(z.gte(0), z.lte(maxSupplyQuantity))
});
const supplyUsage = supplyUsageDraftSchema.check(z.refine(value => value.quantity > 0));
const supplyUsageList = z.array(supplyUsage).check(z.maxLength(maxSuppliesPerQuote),
  z.refine(items => new Set(items.map(item => item.supplyId)).size === items.length));

const quoteInputs = z.object({
  printerId: text, channelId: z.string().check(z.minLength(1), z.maxLength(167)),
  minutes: z.int().check(z.gte(0), z.lte(60_000_000_059)),
  materials: z.array(z.object({ grams: amount, purge: amount,
    /** The filament roll this color is printed with; production takes its grams out of that roll. */
    supplyId: z.optional(text),
    /** Cost of this color when it differs from `filament`, taken from the roll's last purchase. */
    pricePerKg: z.optional(amount.check(z.gte(0.01), z.lte(MAX_FILAMENT_PRICE_PER_KG))),
    /** The price per kg was typed for this quote (a sale price, for instance), not taken from the roll. */
    manualPrice: z.optional(z.boolean()) })).check(z.minLength(1), z.maxLength(32)),
  filament: z.optional(z.object({ type: z.enum(filamentTypes),
    pricePerKg: amount.check(z.gte(0.01), z.lte(MAX_FILAMENT_PRICE_PER_KG)) })),
  labor: amount, packaging: amount, finishing: z.optional(amount), extras: amount, waste: amount.check(z.lte(100)),
  laborMinutes: z.optional(z.int().check(z.gte(0), z.lte(60_000_000))), laborRate: z.optional(amount),
  mode: z.enum(['margin', 'markup']), target: amount.check(z.lte(10000)), discount: amount.check(z.lt(100)),
  shop: z.optional(quoteShop), supplies: z.optional(supplyUsageList)
});
const product = z.object({ id: text, name: text, channel: text, units, cost: amount, price: amount, fees: amount,
  estimated: z.boolean(), taxPending: z._default(z.boolean(), true), date, inputs: z.optional(quoteInputs),
  description: z.optional(z.string().check(z.maxLength(500))) });
const sale = z.object({ id: text, name: text, units, revenue: amount, cost: amount, fees: amount, date,
  orderId: z.optional(text), estimated: z.optional(z.boolean()),
  productId: z.optional(text), skipSupplies: z.optional(z.boolean()), filamentId: z.optional(text),
  /** Pieces taken from the ready stock instead of printed for this sale. */
  readyUnits: z.optional(units) })
  .check(z.refine(item => Math.abs(item.revenue - item.cost - item.fees) <= 1e12));
const orderProfitReview = z.object({
  units, inputs: quoteInputs, printer, energy: amount,
  rate: z.object({ name: text, fee: amount.check(z.lt(100)), fixed: amount, confirmed: z.boolean(),
    taxRate: z.optional(amount.check(z.lt(100))) })
});
const productionPlan = z.object({ units, inputs: quoteInputs });
const orderPayment = z.object({
  id: text, date, amount: amount.check(z.positive(), z.refine(value => value === Math.round(value * 100) / 100)),
  method: z.enum(paymentMethodIds),
  note: z.optional(text)
});
const orderItem = z.object({ id: text, productId: z.optional(text), name: text, units, total: amount,
  productionPlan: z.optional(productionPlan), readyUnits: z.optional(units),
  /** The real weight, time and costs of this piece, checked after printing. */
  profitReview: z.optional(orderProfitReview) });
/** Catalog pieces printed ahead to keep ready for sale. */
const stockRun = z.object({ id: text, productId: text, name: text, units, date, filamentId: z.optional(text) });
/** A physical count of finished pieces available for sale, excluding reservations. */
const readyStockCount = z.object({
  id: text, productId: text, date,
  quantity: z.int().check(z.gte(0), z.lte(maxSupplyStock)),
  previousQuantity: z.int()
});
/** A print that went wrong: the filament lost comes out of the rolls and its cost is charged to the order. */
const printFailure = z.object({ id: text, date,
  rolls: z.array(z.object({ supplyId: text, grams: z.int().check(z.gte(1), z.lte(100_000)) })).check(z.maxLength(32)),
  /** Filament cost of the loss when it was registered. */
  cost: amount,
  minutes: z.optional(z.int().check(z.gte(0), z.lte(100_000))), printerId: z.optional(text), note: z.optional(text) });
const uniqueItems = <T extends { id: string }>(list: T[]) => new Set(list.map(item => item.id)).size === list.length;
const note = z.string().check(z.maxLength(1000));
const link = z.string().check(z.maxLength(500), z.regex(/^https?:\/\/\S+$/i));
const order = z.object({
  id: text, productId: z.optional(text), name: text, customer: z.optional(text), units, total: amount,
  items: z.optional(z.array(orderItem).check(z.minLength(2), z.maxLength(50), z.refine(uniqueItems))),
  notes: z.optional(note), fileLink: z.optional(link), filamentId: z.optional(text),
  /** Pieces taken from the ready stock instead of printed for this order. */
  readyUnits: z.optional(units),
  dueDate: z.optional(date), status: z.enum(orderStages), updatedAt: z.iso.datetime(),
  productionPlan: z.optional(productionPlan),
  profitReview: z.optional(orderProfitReview),
  checklist: z.optional(z.object({ file: z.optional(z.boolean()), sliced: z.optional(z.boolean()), printed: z.optional(z.boolean()),
    finished: z.optional(z.boolean()), packed: z.optional(z.boolean()) })),
  payments: z.optional(z.array(orderPayment).check(z.maxLength(100),
    z.refine(list => new Set(list.map(item => item.id)).size === list.length))),
  failures: z.optional(z.array(printFailure).check(z.maxLength(100), z.refine(uniqueItems)))
});
const proposalItem = z.object({ id: text, productId: z.optional(text), name: text, units, unitPrice: amount,
  productionPlan: z.optional(productionPlan) });
const proposal = z.object({
  id: text, productId: z.optional(text), name: text, customer: text, units, unitPrice: amount,
  items: z.optional(z.array(proposalItem).check(z.minLength(2), z.maxLength(50), z.refine(uniqueItems))),
  total: z.optional(amount.check(z.refine(value => value === Math.round(value * 100) / 100))),
  description: z.optional(z.string().check(z.maxLength(500))), issuedOn: date, validUntil: date, dueDate: date,
  productionPlan: z.optional(productionPlan), orderId: z.optional(text),
  number: z.optional(z.int().check(z.gte(1), z.lte(999_999)))
}).check(z.refine(item => (item.total ?? item.unitPrice * item.units) <= 1e12 &&
  item.issuedOn <= item.validUntil && item.validUntil <= item.dueDate));

function records<S extends z.ZodMiniType<{ id: string }>>(schema: S) {
  return z.array(schema).check(z.maxLength(10_000), z.refine(list => new Set(list.map(record => record.id)).size === list.length));
}

/**
 * `includedInCountId`: bought on the day of a count and already in it. `addedAfterCountId`: bought before a count but
 * registered after it, so not in it (without this mark such a back-dated purchase is a historical record).
 */
const supplyPurchase = z.object({ id: text, quantity: units, total: amount, date, includedInCountId: z.optional(text),
  addedAfterCountId: z.optional(text) });
const stockQuantity = z.int().check(z.gte(0), z.lte(maxSupplyStock));
const supplyStockCount = z.object({
  id: text, date, quantity: stockQuantity, previousQuantity: z.int().check(z.gte(0)),
  purchaseCount: z.int().check(z.gte(0), z.lte(10_000)), note: z.optional(text),
  consumptionCount: z.optional(z.int().check(z.gte(0), z.lte(100_000)))
});
const supplyConsumption = z.object({
  id: text, date, orderId: z.optional(text), saleId: z.optional(text), runId: z.optional(text), note: z.optional(text),
  /** Filament lost in a failed print of the order, kept apart from what production uses. */
  failure: z.optional(z.boolean()),
  quantity: z.int().check(z.gte(-maxSupplyStock), z.lte(maxSupplyStock), z.refine(value => value !== 0))
});
const supply = z.object({
  id: text, name: text, archived: z.optional(z.boolean()), purchases: records(supplyPurchase),
  /** A filament roll is counted in grams and taken out of stock by the weight of the prints. */
  filamentType: z.optional(z.enum(filamentTypes)),
  color: z.optional(z.string().check(z.regex(/^#[0-9a-f]{6}$/i))),
  /** Net filament in one full roll and the weight of the empty spool, in grams, to read the scale. */
  rollWeight: z.optional(z.int().check(z.gte(1), z.lte(100_000))),
  spoolWeight: z.optional(z.int().check(z.gte(0), z.lte(5_000))),
  stockCounts: z.optional(records(supplyStockCount)), minimum: z.optional(stockQuantity),
  consumptions: z.optional(z.array(supplyConsumption).check(z.maxLength(100_000),
    z.refine(list => new Set(list.map(record => record.id)).size === list.length)))
}).check(z.refine(item => (item.stockCounts ?? []).every(count => count.purchaseCount <= item.purchases.length &&
  (count.consumptionCount ?? 0) <= (item.consumptions?.length ?? 0))));
const customer = z.object({
  id: text, name: text,
  phone: z.optional(z.string().check(z.maxLength(30), z.regex(/^[0-9+()\s.-]*[0-9][0-9+()\s.-]*$/))),
  email: z.optional(z.string().check(z.maxLength(160))),
  instagram: z.optional(z.string().check(z.refine(value => instagramUsername(value) === value))),
  notes: z.optional(z.string().check(z.maxLength(500)))
});

const expense = z.object({ id: text, name: text, amount: amount.check(z.positive()), date,
  /** Repeats every month from `date` until `until`, when given. */
  monthly: z.optional(z.boolean()), until: z.optional(date) });

/** A price seen in the market. Prices of the same source and seller make that competitor's history. */
const marketPrice = z.object({ id: text, date, source: z.enum(marketSources), seller: z.optional(text),
  price: amount.check(z.positive()), link: z.optional(link) });
/** A product followed in Mercado, in the catalog or not. */
const marketItem = z.object({ id: text, name: text, stage: z.enum(marketStages), createdOn: date,
  /** The catalog piece, whose cost and printing time are used. */
  productId: z.optional(text),
  /** Weight and time of one piece in the slicer, for a product not in the catalog yet. */
  estimate: z.optional(z.object({ grams: amount.check(z.positive(), z.lte(100_000)),
    minutes: z.int().check(z.gte(1), z.lte(100_000)), extras: z.optional(amount) })),
  /** Same ids as in a quote: direct, nuvemshop or custom:<id>. */
  channelId: z.string().check(z.minLength(1), z.maxLength(167)),
  demand: z.optional(z.enum(marketDemands)),
  /** How many ads the search shows. */
  competitors: z.optional(z.int().check(z.gte(0), z.lte(10_000_000))),
  /** Change of interest in %, as read in Google Trends. */
  trend: z.optional(z.number().check(z.gte(-100), z.lte(10_000))),
  ease: z.optional(z.enum(marketEases)),
  /** When demand, ads or trend were last informed. */
  checkedOn: z.optional(date),
  license: z.enum(marketLicenses), modelLink: z.optional(link), season: z.optional(z.enum(marketSeasons)), notes: z.optional(note),
  prices: records(marketPrice),
  /** Prices found by the radar that the person rejected. */
  ignoredPrices: z.optional(z.array(text).check(z.maxLength(1000))) });

const schema = z.object({
  version: z.literal(1),
  settings: z.object({ energy: amount, target: amount.check(z.lt(100)),
    minimumMargin: z.optional(amount.check(z.lt(100))), profile,
    defaultPackaging: z.optional(amount), defaultFinishing: z.optional(amount),
    defaultPrinterId: z.optional(text),
    taxRate: z.optional(amount.check(z.lt(100))), laborRate: z.optional(amount),
    printHoursPerDay: z.optional(z.number().check(z.gt(0), z.lte(24))),
    pixKey: z.optional(z.string().check(z.maxLength(160))),
    depositPercent: z.optional(amount.check(z.lte(100))),
    leadDays: z.optional(z.int().check(z.gte(0), z.lte(365))),
    validityDays: z.optional(z.int().check(z.gte(1), z.lte(365))),
    setupDismissed: z.optional(z.boolean()),
    backupDownloadedAt: z.optional(date),
    marginVersion: z.optional(z.literal(1)), nuvemshop: z.optional(nuvemshop) }),
  printers: records(printer), filaments: records(filament), channels: records(channel),
  products: records(product), sales: records(sale),
  orders: z._default(records(order), []), proposals: z._default(records(proposal), []),
  supplies: z._default(records(supply), []),
  customers: z._default(records(customer), []),
  expenses: z._default(records(expense), []),
  stockRuns: z._default(records(stockRun), []),
  readyStockCounts: z.optional(records(readyStockCount)),
  market: z.optional(records(marketItem))
});

export type Data = z.infer<typeof schema>;
export type Printer = z.infer<typeof printer>;
export type Channel = z.infer<typeof channel>;
export type Product = z.infer<typeof product>;
export type QuoteInputs = z.infer<typeof quoteInputs>;
export type Sale = z.infer<typeof sale>;
export type Order = z.infer<typeof order>;
export type Proposal = z.infer<typeof proposal>;
export type Supply = z.infer<typeof supply>;
export type SupplyPurchase = z.infer<typeof supplyPurchase>;
export type SupplyUsage = z.infer<typeof supplyUsage>;
export type OrderPayment = z.infer<typeof orderPayment>;
export type OrderProfitReview = z.infer<typeof orderProfitReview>;
export type Customer = z.infer<typeof customer>;
export type Expense = z.infer<typeof expense>;
export type OrderItem = z.infer<typeof orderItem>;
export type PrintFailure = z.infer<typeof printFailure>;
export type StockRun = z.infer<typeof stockRun>;
export type ProposalItem = z.infer<typeof proposalItem>;
export type MaintenanceTask = z.infer<typeof maintenanceTask>;
export type MarketItem = z.infer<typeof marketItem>;
export type MarketPrice = z.infer<typeof marketPrice>;
export type Profile = z.infer<typeof profile>;

export const initial = (): Data => ({
  version: 1,
  settings: { energy: 1, target: DEFAULT_MARGIN, profile: 'Pessoa física', marginVersion: 1 },
  printers: [{ id: 'creality-hi', name: 'Creality Hi', price: 3000, watts: 150, life: 5000, estimated: true }],
  filaments: [{ id: 'pla', name: 'PLA · Amarelo', price: FILAMENT_PRICE_PER_KG, color: '#facc15' }],
  channels: [{ id: 'direct', name: 'Venda direta', fee: 0, fixed: 0, confirmed: false }],
  products: [],
  sales: [],
  orders: [],
  proposals: [],
  supplies: [],
  customers: [],
  expenses: [],
  stockRuns: []
});

/** Largest account data the app saves; the table accepts up to 2 MB. */
export const STORAGE_LIMIT_BYTES = 1_800_000;
/** Size of the data as it is saved, in bytes. */
export const dataBytes = (data: Data) => new TextEncoder().encode(JSON.stringify(data)).length;

export function parseData(value: unknown): Data {
  const parsed = z.safeParse(schema, value);
  if (!parsed.success) throw new Error('Dados inválidos ou incompatíveis. Confira os campos preenchidos.');
  const data = parsed.data;
  if (!data.settings.marginVersion) {
    data.settings = { ...data.settings, target: Math.max(data.settings.target, DEFAULT_MARGIN), marginVersion: 1 };
  }
  return data;
}

export function csv(rows: (string | number)[][]) {
  return '\uFEFF' + rows.map(row => row.map(value => {
    const source = typeof value === 'number' ? String(value).replace('.', ',') : value;
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(source) ? "'" + source : source;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n');
}
