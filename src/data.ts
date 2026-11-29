import { z } from 'zod';

const text = z.string().max(160).refine(value => Boolean(value.trim()));
const amount = z.number().min(0).max(1e12);
const units = z.number().int().min(1).max(1_000_000);
const date = z.iso.date();
const profile = z.enum(['Pessoa física', 'Pessoa jurídica']);
const printer = z.object({ id: text, name: text, price: amount, watts: amount, life: amount.positive(), estimated: z.boolean() });
const filament = z.object({ id: text, name: text, price: amount, color: z.string().regex(/^#[0-9a-f]{6}$/i) });
const channel = z.object({ id: text, name: text, fee: amount.lt(100), fixed: amount, confirmed: z.boolean() });
const product = z.object({ id: text, name: text, channel: text, units, cost: amount, price: amount, fees: amount,
  estimated: z.boolean(), taxPending: z.boolean().default(true), date });
const sale = z.object({ id: text, name: text, units, revenue: amount, cost: amount, fees: amount, date })
  .refine(item => Math.abs(item.revenue - item.cost - item.fees) <= 1e12);
const movement = z.object({ id: text, filamentId: text, filamentName: text, date,
  grams: z.number().positive().max(1e9).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-5),
  direction: z.enum(['in', 'out']), note: text });

function records<S extends z.ZodType<{ id: string }>>(schema: S) {
  return z.array(schema).max(10_000).refine(list => new Set(list.map(record => record.id)).size === list.length);
}

const schema = z.object({
  version: z.literal(1),
  settings: z.object({ energy: amount, target: amount.lt(100), profile }),
  printers: records(printer), filaments: records(filament), channels: records(channel),
  products: records(product), sales: records(sale), stock: records(movement).default([])
});

export type Data = z.infer<typeof schema>;
export type Printer = z.infer<typeof printer>;
export type Filament = z.infer<typeof filament>;
export type Channel = z.infer<typeof channel>;
export type Product = z.infer<typeof product>;
export type Sale = z.infer<typeof sale>;
export type Movement = z.infer<typeof movement>;
export type Profile = z.infer<typeof profile>;

export const initial = (): Data => ({
  version: 1,
  settings: { energy: 1, target: 50, profile: 'Pessoa física' },
  printers: [{ id: 'creality-hi', name: 'Creality Hi', price: 3000, watts: 150, life: 5000, estimated: true }],
  filaments: [{ id: 'pla', name: 'PLA · Amarelo', price: 130, color: '#facc15' }],
  channels: [{ id: 'direct', name: 'Venda direta', fee: 0, fixed: 0, confirmed: false }],
  products: [],
  sales: [],
  stock: []
});

export function stockBalances(movements: Movement[]) {
  // Represent grams in hundredths to avoid negative balances caused by binary decimals.
  const balances = new Map<string, number>();
  for (const item of [...movements].sort((a, b) => a.date.localeCompare(b.date))) {
    const delta = Math.round(item.grams * 100) * (item.direction === 'in' ? 1 : -1);
    const balance = (balances.get(item.filamentId) ?? 0) + delta;
    if (!Number.isSafeInteger(balance) || balance < 0) {
      throw new Error('O movimento deixaria o saldo de filamento negativo ou fora do limite.');
    }
    balances.set(item.filamentId, balance);
  }
  return new Map([...balances].map(([id, value]) => [id, value / 100]));
}

export function parseData(value: unknown): Data {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error('Dados inválidos ou incompatíveis. Confira os campos preenchidos.');
  stockBalances(parsed.data.stock);
  return parsed.data;
}

export function csv(rows: (string | number)[][]) {
  return '\uFEFF' + rows.map(row => row.map(value => {
    const source = typeof value === 'number' ? String(value).replace('.', ',') : value;
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(source) ? "'" + source : source;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n');
}
