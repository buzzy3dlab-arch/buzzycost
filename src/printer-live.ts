import * as z from 'zod/mini';
import type { Data } from './data';

/** What the bridge sends about a printer; anything missing or out of shape is left out. */
const finite = z.optional(z.nullable(z.number().check(z.refine(Number.isFinite))));
const liveSchema = z.object({
  state: z.string().check(z.maxLength(40)),
  file: z.optional(z.nullable(z.string().check(z.maxLength(500)))),
  progress: finite, printedSeconds: finite, remainingSeconds: finite, layer: finite, layers: finite,
  nozzle: finite, nozzleTarget: finite, bed: finite, bedTarget: finite, endedAt: finite,
  message: z.optional(z.nullable(z.string().check(z.maxLength(500))))
});
export type LiveStatus = z.infer<typeof liveSchema>;
/**
 * updatedAt is the account's time of the last send; observedAt is this device's time when the app saw a new send arrive,
 * so a phone or computer with the clock a few minutes off still shows the printer live.
 */
export type LiveRecord = { printerId: string; status: LiveStatus; updatedAt: string; observedAt?: number };

/**
 * Milliseconds of a time sent by the account. Postgres sends microseconds ("…:02.123456+00:00"), which some browsers
 * (older Safari on iPhone) cannot read, so the parts are read here. NaN when it is not a time.
 */
export function timestamp(value: string) {
  const parts = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(value.trim());
  if (!parts) return Date.parse(value);
  const [, date, minutes, seconds = '00', fraction = '', zone = 'Z'] = parts;
  const offset = /^[+-]\d{2}$/.test(zone) ? `${zone}:00` : /^[+-]\d{4}$/.test(zone) ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone.toUpperCase();
  return Date.parse(`${date}T${minutes}:${seconds}.${fraction.padEnd(3, '0').slice(0, 3)}${offset}`);
}

export function parseLiveStatus(value: unknown): LiveStatus | null {
  const parsed = z.safeParse(liveSchema, value);
  return parsed.success ? parsed.data : null;
}

/** The bridge sends at least once a minute; after this long without news it is probably off. */
export const LIVE_STALE_MS = 3 * 60_000;

export type LiveKind = 'printing' | 'paused' | 'done' | 'cancelled' | 'error' | 'idle' | 'offline' | 'stale';

const clock = (date: Date) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(date);
const dayOf = (date: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(date);

/** "2 h 05 min", "45 min" or "menos de 1 min". */
export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/** "às 15:40", "amanhã às 08:10" or "em 17/12 às 09:00", in Brazil time. */
export function finishTime(at: Date, now: Date) {
  const day = dayOf(at);
  const today = dayOf(now);
  const tomorrow = dayOf(new Date(now.getTime() + 86_400_000));
  if (day === today) return `às ${clock(at)}`;
  if (day === tomorrow) return `amanhã às ${clock(at)}`;
  return `em ${day.slice(8, 10)}/${day.slice(5, 7)} às ${clock(at)}`;
}

/** The file name without folder and extension, as a person would call the print. */
export function printName(file?: string | null) {
  if (!file) return '';
  return file.split('/').pop()!.replace(/\.(gcode|g|gco|bgcode)$/i, '');
}

/** The slicer's time estimate written in the file name, like "…_PLA_12h16m30s.gcode" (Creality Print, Orca). Seconds or null. */
export function fileEstimate(file?: string | null) {
  // The last piece of the name that is only a duration: 12h16m30s, 1d2h3m, 45m10s.
  const piece = printName(file).split(/[_\s.-]+/).reverse()
    .find(part => /^(\d{1,3}d)?(\d{1,3}h)?(\d{1,3}m)?(\d{1,2}s)?$/i.test(part) && /\d[hm]/i.test(part));
  if (!piece) return null;
  const unit = { d: 86_400, h: 3_600, m: 60, s: 1 } as const;
  let total = 0;
  for (const [, amount, name] of piece.toLowerCase().matchAll(/(\d+)([dhms])/g)) total += Number(amount) * unit[name as keyof typeof unit];
  return total > 0 ? total : null;
}

/** Seconds left: the bridge's figure, or else the file name's estimate less what was printed. */
export function remaining(status: LiveStatus) {
  if (status.remainingSeconds != null) return status.remainingSeconds;
  const estimate = fileEstimate(status.file);
  if (!estimate) return null;
  const printed = status.printedSeconds ?? 0;
  const progress = Math.min(1, Math.max(0, status.progress ?? 0));
  return Math.max(0, printed > 0 ? estimate - printed : estimate * (1 - progress));
}

export type LiveView = {
  kind: LiveKind; title: string; detail: string; progress: number | null;
  /** Small facts for the card: layer and temperatures. */
  facts: string[];
};

/** How a printer's live status reads on the screen. */
export function liveView(record: LiveRecord, now: Date): LiveView {
  const { status } = record;
  const sent = timestamp(record.updatedAt);
  // The latest of the two clocks: the account's, and this device's when it saw the send arrive.
  const updated = new Date(Math.max(Number.isFinite(sent) ? sent : -Infinity, record.observedAt ?? -Infinity));
  const name = printName(status.file);
  const facts: string[] = [];
  if (status.layer && status.layers) facts.push(`Camada ${status.layer} de ${status.layers}`);
  if (status.nozzle != null) facts.push(`Bico ${Math.round(status.nozzle)}°${status.nozzleTarget ? `/${Math.round(status.nozzleTarget)}°` : ''}`);
  if (status.bed != null) facts.push(`Mesa ${Math.round(status.bed)}°${status.bedTarget ? `/${Math.round(status.bedTarget)}°` : ''}`);
  if (!Number.isFinite(updated.getTime()) || now.getTime() - updated.getTime() > LIVE_STALE_MS) {
    return { kind: 'stale', title: 'Sem sinal da ponte',
      detail: Number.isFinite(updated.getTime())
        ? `Último sinal ${finishTime(updated, now)}. O computador da ponte está ligado e com o programa aberto?`
        : 'A ponte ainda não enviou nada. Veja a mensagem na janela da ponte (ou no arquivo buzzy-ponte-log.txt, na pasta dela).',
      progress: null, facts: [] };
  }
  const progress = status.progress == null ? null : Math.min(1, Math.max(0, status.progress));
  const percent = progress === null ? '' : `${Math.floor(progress * 100)}%`;
  const ended = status.endedAt ? new Date(status.endedAt * 1000) : null;
  switch (status.state) {
    case 'printing': {
      const sentLeft = remaining(status);
      // Counted from the send, so the time keeps going down between sends.
      const finish = sentLeft == null ? null : updated.getTime() + sentLeft * 1000;
      const detail = finish != null
        ? `${percent} · faltam ${duration(Math.max(0, finish - now.getTime()) / 1000)} · termina ${finishTime(new Date(Math.round(finish / 60_000) * 60_000), now)}`
        : percent;
      return { kind: 'printing', title: `Imprimindo${name ? `: ${name}` : ''}`, detail, progress, facts };
    }
    case 'paused':
      return { kind: 'paused', title: `Pausada${name ? `: ${name}` : ''}`,
        detail: [percent, status.message ?? 'Confira a impressora (filamento, CFS ou pausa manual).'].filter(Boolean).join(' · '), progress, facts };
    case 'complete':
      return { kind: 'done', title: `Impressão concluída${name ? `: ${name}` : ''}`,
        detail: [ended && `Terminou ${finishTime(ended, now)}`, status.printedSeconds ? `${duration(status.printedSeconds)} imprimindo` : '']
          .filter(Boolean).join(' · ') || 'A impressora está livre.', progress: null, facts: [] };
    case 'cancelled':
      return { kind: 'cancelled', title: `Impressão cancelada${name ? `: ${name}` : ''}`,
        detail: ended ? `Cancelada ${finishTime(ended, now)}. A impressora está livre.` : 'A impressora está livre.', progress: null, facts: [] };
    case 'error':
      return { kind: 'error', title: name ? `Erro na impressão: ${name}` : 'Impressora com erro',
        detail: status.message ?? 'Confira a tela da impressora.', progress, facts };
    case 'offline':
      return { kind: 'offline', title: 'Impressora sem resposta',
        detail: 'A ponte está ligada, mas a impressora não respondeu. Ela está ligada e no Wi-Fi?', progress: null, facts: [] };
    default:
      return { kind: 'idle', title: 'Impressora livre', detail: 'Nenhuma impressão em andamento.', progress: null, facts };
  }
}

export type LiveNotice = { id: string; severity: 'high' | 'medium'; version: string; title: string; detail: string };

/**
 * Notices from the printer: a print that ended while orders are in production (time to mark them ready),
 * a pause and an error. Old news (ended more than 12 hours ago) and a bridge without signal do not call attention.
 */
export function liveNotices(records: readonly LiveRecord[], data: Pick<Data, 'orders' | 'printers'>, now: Date): LiveNotice[] {
  const notices: LiveNotice[] = [];
  const printing = data.orders.filter(order => order.status === 'printing');
  for (const record of records) {
    const view = liveView(record, now);
    const printer = data.printers.find(item => item.id === record.printerId)?.name ?? 'Impressora';
    const { status } = record;
    const ended = status.endedAt ? status.endedAt * 1000 : null;
    const version = `${status.file ?? ''}|${status.endedAt ?? ''}`;
    if (view.kind === 'done' && printing.length && ended && now.getTime() - ended < 12 * 3_600_000) {
      notices.push({ id: `live-done-${record.printerId}`, severity: 'medium', version, title: view.title,
        detail: `${printer} · ${printing.length === 1 ? `Marque ${printing[0].name} como pronta` : `${printing.length} encomendas em produção: marque as que ficaram prontas`}.` });
    } else if (view.kind === 'paused') {
      notices.push({ id: `live-paused-${record.printerId}`, severity: 'medium', version, title: `${printer} pausada`, detail: view.detail });
    } else if (view.kind === 'error') {
      notices.push({ id: `live-error-${record.printerId}`, severity: 'high', version: `${version}|${status.message ?? ''}`,
        title: `${printer}: ${view.title.toLowerCase()}`, detail: view.detail });
    }
  }
  return notices;
}

/** A random key for a bridge, and the SHA-256 the account keeps of it. */
export async function newBridgeKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return { token, hash: [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('') };
}

/** A printer address typed by the user: an IP or a host name, without http:// or port. */
export function cleanPrinterAddress(value: string) {
  const address = value.trim().replace(/^https?:\/\//i, '').replace(/[:/].*$/, '');
  return /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i.test(address) ? address : null;
}

/** The bridge script with the account settings filled in. */
export function bridgeScript(template: string, config: { url: string; key: string; token: string; printer: string; name: string }) {
  const json = JSON.stringify(config);
  if (json.includes("'''")) throw new Error('Configuração inválida para a ponte.');
  if (!template.includes('__BUZZY_CONFIG__')) throw new Error('O arquivo da ponte está incompleto. Recarregue o app e tente de novo.');
  return template.replace('__BUZZY_CONFIG__', () => json);
}
