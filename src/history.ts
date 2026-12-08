import type { Data, Supply } from './data';
import { addDays } from './proposals';

type Consumption = NonNullable<Supply['consumptions']>[number];

/** History older than this many days can be compacted: it is outside the reports and forecasts. */
export const COMPACT_AFTER_DAYS = 400;

const recordKey = (record: Consumption) => record.orderId ? `o:${record.orderId}:${record.failure ? 1 : 0}`
  : record.saleId ? `s:${record.saleId}` : record.runId ? `r:${record.runId}` : 'other';

/** Merges old records of the same order, sale or production into one, keeping every total the same. */
function mergeOld(records: Consumption[], cutoff: string) {
  const old = records.filter(record => record.date < cutoff);
  if (old.length < 2) return records;
  const groups = new Map<string, Consumption>();
  for (const record of old) {
    const key = recordKey(record);
    const merged = groups.get(key);
    groups.set(key, merged ? { ...merged, quantity: merged.quantity + record.quantity, date: record.date > merged.date ? record.date : merged.date }
      : key === 'other' ? { ...record, note: 'Histórico compactado' } : record);
  }
  const kept = [...groups.values()].filter(record => record.quantity !== 0);
  return kept.length < old.length ? [...kept, ...records.filter(record => record.date >= cutoff)] : records;
}

/**
 * Compacts the stock history of a supply: old records of the same order, sale or production become one.
 * Records before and after the last physical count are merged separately, so the stock stays exact.
 */
export function compactSupply(supply: Supply, cutoff: string): Supply {
  const records = supply.consumptions ?? [];
  const counts = supply.stockCounts ?? [];
  const boundary = counts.at(-1)?.consumptionCount ?? 0;
  const before = mergeOld(records.slice(0, boundary), cutoff);
  const after = mergeOld(records.slice(boundary), cutoff);
  if (before.length + after.length === records.length) return supply;
  return { ...supply, consumptions: [...before, ...after],
    stockCounts: counts.map(count => ({ ...count, consumptionCount: Math.min(count.consumptionCount ?? 0, before.length) })) };
}

/** What compacting the history would save today. */
export function historySize(data: Data, day: string) {
  const cutoff = addDays(day, -COMPACT_AFTER_DAYS);
  let records = 0;
  let compacted = 0;
  for (const supply of data.supplies) {
    records += supply.consumptions?.length ?? 0;
    compacted += compactSupply(supply, cutoff).consumptions?.length ?? 0;
  }
  return { bytes: new Blob([JSON.stringify(data)]).size, records, removable: records - compacted, cutoff };
}

export function compactHistory(data: Data, day: string): Data {
  const cutoff = addDays(day, -COMPACT_AFTER_DAYS);
  return { ...data, supplies: data.supplies.map(supply => compactSupply(supply, cutoff)) };
}
