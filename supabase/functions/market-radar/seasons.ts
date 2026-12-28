/** Brazilian dates that move sales. Used by the radar and by the app; no imports, so both can load it. */
export const seasons = ['back-to-school', 'carnival', 'women', 'easter', 'mothers', 'valentines', 'june', 'fathers', 'children', 'aparecida',
  'teachers', 'halloween', 'black-friday', 'christmas'] as const;
export type Season = typeof seasons[number];

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const iso = (year: number, month: number, date: number) => new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10);
/** The nth given weekday (0 is Sunday) of a month. */
function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return iso(year, month, 1 + (weekday - first + 7) % 7 + (nth - 1) * 7);
}

/** Easter Sunday (Gregorian calendar, Meeus/Jones/Butcher). */
function easter(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return iso(year, Math.floor(n / 31), n % 31 + 1);
}

export function seasonDate(season: Season, year: number): string {
  switch (season) {
    case 'back-to-school': return iso(year, 2, 1);
    case 'carnival': return addDays(easter(year), -47);
    case 'women': return iso(year, 3, 8);
    case 'easter': return easter(year);
    case 'mothers': return nthWeekday(year, 5, 0, 2);
    case 'valentines': return iso(year, 6, 12);
    case 'june': return iso(year, 6, 24);
    case 'fathers': return nthWeekday(year, 8, 0, 2);
    case 'children': return iso(year, 10, 12);
    case 'aparecida': return iso(year, 10, 12);
    case 'teachers': return iso(year, 10, 15);
    case 'halloween': return iso(year, 10, 31);
    case 'black-friday': return addDays(nthWeekday(year, 11, 4, 4), 1);
    case 'christmas': return iso(year, 12, 25);
  }
}

/** The dates from today up to `days` ahead, closest first. */
export function nextSeasons(day: string, days: number) {
  const year = Number(day.slice(0, 4));
  const limit = addDays(day, days);
  return seasons.flatMap(season => [year, year + 1].map(entry => ({ season, date: seasonDate(season, entry) })))
    .filter(({ date }) => date >= day && date <= limit).sort((a, b) => a.date.localeCompare(b.date));
}
