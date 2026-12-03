export type SlicerReading = { grams: number | null; minutes: number | null };

const weightLabels = [
  /^(?:total (?:filament|material)(?: (?:used|weight))?|(?:filament|material) total|(?:peso|consumo) total(?: de filamento)?|total (?:de|do) filamento)\b/,
  /^(?:filament used|filament weight|material used|material weight|filamento (?:usado|utilizado|consumido)|(?:peso|consumo) (?:de|do) (?:filamento|material))\b/,
  /^(?:total|filamento|material|filament)(?=\s*[:=]|\s+\d|\s*$)/
];
const timeLabels = [
  /^(?:total (?:(?:printing|print|estimated) )?time|(?:printing|print) time total|tempo total(?: de impressao)?|tempo de impressao total)\b/,
  /^(?:estimated (?:print(?:ing)? )?time|(?:print(?:ing)? )time|tempo estimado(?: de impressao)?|tempo de impressao(?: estimado)?|duracao da impressao)\b/
];

function normalizedNumber(raw: string) {
  const clean = raw.replace(/\s/g, '');
  const separators = clean.match(/[.,]/g) ?? [];
  const last = Math.max(clean.lastIndexOf(','), clean.lastIndexOf('.'));
  if (last < 0) return Number(clean);
  const integer = clean.slice(0, last);
  const fraction = clean.slice(last + 1);
  if (separators.length === 1) {
    // 1,234 g could be 1.234 g or 1,234 g depending on the fatiador's locale.
    if (fraction.length === 3 && /^[1-9]\d{0,2}$/.test(integer)) return null;
    return Number(integer + '.' + fraction);
  }
  const separator = clean[last];
  const groups = integer.split(separator === '.' ? ',' : '.');
  if (groups.length < 2 || !/^[1-9]\d{0,2}$/.test(groups[0]) || groups.slice(1).some(group => !/^\d{3}$/.test(group))) return null;
  return Number(groups.join('') + '.' + fraction);
}

function readGrams(value: string) {
  const matches = [...value.matchAll(/(?<![\w.,])(-?\d+(?:[ ]\d{3})*(?:[.,]\d+)*)\s*(kg|g|gr|gramas?|grams?)\b/g)];
  if (matches.length !== 1) return null;
  const [, raw, unit] = matches[0];
  const number = normalizedNumber(raw);
  if (number === null) return null;
  const grams = unit === 'kg' ? Number((number * 1000).toFixed(6)) : number;
  return grams > 0 && grams <= 1e9 ? grams : null;
}

function readMinutes(value: string) {
  const clock = /^\s*(\d{1,10}):([0-5]\d):([0-5]\d)\s*$/.exec(value);
  if (clock) {
    const total = Number(clock[1]) * 60 + Number(clock[2]) + (Number(clock[3]) > 0 ? 1 : 0);
    return total > 0 && total <= 60_000_000_059 ? total : null;
  }
  const units = /^\s*(?:(\d+)\s*(?:dias?|days?|d)\s*)?(?:(\d+)\s*(?:horas?|hours?|hrs?|h)\s*)?(?:(\d+)\s*(?:minutos?|minutes?|mins?|m)\s*)?(?:(\d+)\s*(?:segundos?|seconds?|secs?|s)\s*)?$/.exec(value);
  if (!units) return null;
  const [, days, hours, minutes, seconds] = units;
  if ((days && Number(hours) >= 24) || ((days || hours) && Number(minutes) >= 60) ||
      ((days || hours || minutes) && Number(seconds) >= 60)) return null;
  const total = Number(days ?? 0) * 1440 + Number(hours ?? 0) * 60 + Number(minutes ?? 0) + Math.ceil(Number(seconds ?? 0) / 60);
  return total > 0 && total <= 60_000_000_059 ? total : null;
}

function readMetric(lines: string[], labels: RegExp[], read: (value: string) => number | null) {
  for (const label of labels) {
    const candidates = new Set<number>();
    for (const [index, line] of lines.entries()) {
      const match = label.exec(line);
      if (!match) continue;
      const tail = line.slice(match[0].length).replace(/^(?:\s|[:=–]|-(?=\s))+/, '').trim();
      const next = lines[index + 1];
      const value = read(tail) ?? (!/\d/.test(tail) && next && /^\d/.test(next) ? read(next) : null);
      if (value !== null) candidates.add(value);
    }
    if (candidates.size) return candidates.size === 1 ? [...candidates][0] : null;
  }
  return null;
}

export function parseSlicerPrint(text: string): SlicerReading {
  const lines = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/\r?\n/)
    .map(line => line.trim().replace(/^[^\p{L}\d-]+/u, '').replace(/\s+/g, ' ')).filter(Boolean);
  return { grams: readMetric(lines, weightLabels, readGrams), minutes: readMetric(lines, timeLabels, readMinutes) };
}
