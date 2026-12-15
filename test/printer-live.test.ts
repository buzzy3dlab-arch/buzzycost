import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { withLiveNotices, type AttentionItem } from '../src/attention.ts';
import { initial, type Data } from '../src/data.ts';
import { bridgeScript, cleanPrinterAddress, duration, finishTime, liveNotices, liveView, newBridgeKey, parseLiveStatus,
  printName, fileEstimate, remaining, timestamp, type LiveRecord } from '../src/printer-live.ts';

// 15/12/2026 14:00 in São Paulo (UTC-3).
const now = new Date('2026-12-15T17:00:00.000Z');
const record = (status: LiveRecord['status'], updatedAt = new Date(now.getTime() - 20_000).toISOString()): LiveRecord =>
  ({ printerId: 'creality-hi', status, updatedAt });

test('a print in progress shows the file, percent, time left and finish time in Brazil time', () => {
  const view = liveView(record({ state: 'printing', file: 'pedidos/Mini Jesus x70.gcode', progress: 0.427, remainingSeconds: 5_700,
    layer: 52, layers: 210, nozzle: 219.6, nozzleTarget: 220, bed: 60.2, bedTarget: 60 }), now);
  assert.equal(view.kind, 'printing');
  assert.equal(view.title, 'Imprimindo: Mini Jesus x70');
  assert.equal(view.detail, '42% · faltam 1 h 35 min · termina às 15:35');
  assert.equal(view.progress, 0.427);
  assert.deepEqual(view.facts, ['Camada 52 de 210', 'Bico 220°/220°', 'Mesa 60°/60°']);
});

test('finish times past midnight say tomorrow or the date', () => {
  assert.equal(finishTime(new Date('2026-12-16T11:10:00.000Z'), now), 'amanhã às 08:10');
  assert.equal(finishTime(new Date('2026-12-17T12:00:00.000Z'), now), 'em 17/12 às 09:00');
  // 23:30 in São Paulo is already the 16th in UTC, but still today for the user.
  assert.equal(finishTime(new Date('2026-12-16T02:30:00.000Z'), now), 'às 23:30');
  assert.equal(duration(20), 'menos de 1 min');
  assert.equal(duration(45 * 60), '45 min');
  assert.equal(duration(125 * 60), '2 h 05 min');
  assert.equal(printName('a/b/Vaso.GCODE'), 'Vaso');
  assert.equal(printName(null), '');
});

test('a bridge without news for a few minutes reads as no signal, whatever it last said', () => {
  const view = liveView(record({ state: 'printing', progress: 0.5 }, new Date(now.getTime() - 4 * 60_000).toISOString()), now);
  assert.equal(view.kind, 'stale');
  assert.equal(view.progress, null);
  assert.equal(liveView(record({ state: 'printing' }, ''), now).kind, 'stale');
});

test('paused, done, cancelled, error, offline and idle states', () => {
  const ended = Math.floor((now.getTime() - 30 * 60_000) / 1000);
  assert.equal(liveView(record({ state: 'paused', progress: 0.3 }), now).kind, 'paused');
  const done = liveView(record({ state: 'complete', file: 'Vaso.gcode', endedAt: ended, printedSeconds: 7_200 }), now);
  assert.equal(done.kind, 'done');
  assert.equal(done.detail, 'Terminou às 13:30 · 2 h 00 min imprimindo');
  assert.equal(liveView(record({ state: 'cancelled', endedAt: ended }), now).kind, 'cancelled');
  const error = liveView(record({ state: 'error', message: 'MCU shutdown' }), now);
  assert.equal(error.kind, 'error');
  assert.equal(error.detail, 'MCU shutdown');
  assert.equal(liveView(record({ state: 'offline' }), now).kind, 'offline');
  assert.equal(liveView(record({ state: 'standby' }), now).kind, 'idle');
  // Progress is kept between 0 and 100%.
  assert.equal(liveView(record({ state: 'printing', progress: 1.4 }), now).progress, 1);
});

test('only well-formed status from the bridge is read', () => {
  assert.deepEqual(parseLiveStatus({ state: 'printing', progress: 0.5, file: null }), { state: 'printing', progress: 0.5, file: null });
  assert.equal(parseLiveStatus({ progress: 0.5 }), null);
  assert.equal(parseLiveStatus({ state: 'printing', progress: '50%' }), null);
  assert.equal(parseLiveStatus('printing'), null);
  assert.equal(parseLiveStatus({ state: 'x'.repeat(41) }), null);
});

function data(printing: number): Data {
  const base = initial();
  return { ...base, orders: Array.from({ length: printing }, (_, index) => ({ id: `o${index}`, name: `Peça ${index}`, units: 1, total: 10,
    status: 'printing' as const, updatedAt: '2026-12-15T10:00:00.000Z' })) };
}

test('a finished print calls attention only while orders are in production and only for 12 hours', () => {
  const recent = Math.floor((now.getTime() - 60 * 60_000) / 1000);
  const old = Math.floor((now.getTime() - 13 * 3_600_000) / 1000);
  const done = record({ state: 'complete', file: 'Vaso.gcode', endedAt: recent });
  assert.deepEqual(liveNotices([done], data(0), now), []);
  const [one] = liveNotices([done], data(1), now);
  assert.equal(one.id, 'live-done-creality-hi');
  assert.equal(one.severity, 'medium');
  assert.match(one.detail, /Marque Peça 0 como pronta/);
  assert.match(liveNotices([done], data(3), now)[0].detail, /3 encomendas em produção/);
  assert.deepEqual(liveNotices([record({ state: 'complete', endedAt: old })], data(1), now), []);
  // A new print ending makes a new notice, even if the previous one was seen.
  const next = liveNotices([record({ state: 'complete', file: 'Vaso.gcode', endedAt: recent + 60 })], data(1), now)[0];
  assert.notEqual(next.version, one.version);
});

test('pauses and errors call attention; a bridge without signal does not', () => {
  const paused = liveNotices([record({ state: 'paused', file: 'Vaso.gcode' })], data(0), now);
  assert.equal(paused[0].id, 'live-paused-creality-hi');
  assert.equal(paused[0].severity, 'medium');
  const error = liveNotices([record({ state: 'error', message: 'Filamento acabou' })], data(0), now);
  assert.equal(error[0].severity, 'high');
  assert.equal(error[0].detail, 'Filamento acabou');
  assert.deepEqual(liveNotices([record({ state: 'error' }, new Date(now.getTime() - 10 * 60_000).toISOString())], data(0), now), []);
  assert.deepEqual(liveNotices([record({ state: 'printing', progress: 0.2 })], data(2), now), []);
});

test('live notices join the attention list in their page, most urgent first', () => {
  const items: AttentionItem[] = [
    { id: 'late-a', page: 'orders', severity: 'high', title: 'Atrasada', detail: '', action: 'Ver', target: { type: 'order', id: 'a' } },
    { id: 'file-b', page: 'orders', severity: 'low', title: 'Arquivo', detail: '', action: 'Ver', target: { type: 'order', id: 'b' } }
  ];
  assert.equal(withLiveNotices(items, []), items);
  const merged = withLiveNotices(items, [
    { id: 'live-done-p', severity: 'medium', version: 'v', title: 'Concluída', detail: '' },
    { id: 'live-error-p', severity: 'high', version: 'v', title: 'Erro', detail: '' }
  ]);
  assert.deepEqual(merged.map(item => item.id), ['live-error-p', 'late-a', 'live-done-p', 'file-b']);
  assert.deepEqual(merged.find(item => item.id === 'live-done-p')?.target, { type: 'page', page: 'orders' });
  assert.equal(merged.find(item => item.id === 'live-error-p')?.page, 'printers');
});

test('printer addresses are cleaned of scheme and port, and odd text is refused', () => {
  assert.equal(cleanPrinterAddress(' http://192.168.0.50:7125/printer/info '), '192.168.0.50');
  assert.equal(cleanPrinterAddress('Creality-Hi-7A9F.local'), 'Creality-Hi-7A9F.local');
  assert.equal(cleanPrinterAddress(''), null);
  assert.equal(cleanPrinterAddress('192.168.0.50; rm -rf'), null);
  assert.equal(cleanPrinterAddress("a'b"), null);
});

test('the bridge key is random and the account keeps only its SHA-256', async () => {
  const a = await newBridgeKey();
  const b = await newBridgeKey();
  assert.match(a.token, /^[0-9a-f]{64}$/);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
  assert.notEqual(a.token, b.token);
  const { createHash } = await import('node:crypto');
  assert.equal(a.hash, createHash('sha256').update(a.token).digest('hex'));
});

test('the downloaded bridge carries the account settings and Python reads them intact', () => {
  const template = readFileSync(new URL('../public/ponte/buzzy-ponte.py', import.meta.url), 'utf8');
  const config = { url: 'https://abc.supabase.co', key: 'sb_publishable_x', token: 'f'.repeat(64), printer: '192.168.0.50',
    name: 'Creality "Hi" \\ $& $1 ção' };
  // On Windows a double-click goes through the py launcher: "/usr/bin/env python3" can land on the Microsoft Store stub.
  assert.equal(template.split('\n')[0], '#!/usr/bin/python3');
  const script = bridgeScript(template, config);
  assert.ok(!script.includes('__BUZZY_CONFIG__'));
  assert.throws(() => bridgeScript('sem marcador', config), /incompleto/);
  assert.throws(() => bridgeScript(template, { ...config, name: "a'''b" }), /inválida/);
  let python = '';
  try { python = execFileSync('python3', ['--version'], { encoding: 'utf8' }); } catch { /* no Python here */ }
  if (!python) return;
  const folder = mkdtempSync(join(tmpdir(), 'ponte-'));
  const file = join(folder, 'ponte.py');
  writeFileSync(file, script);
  const read = execFileSync('python3', ['-I', '-c',
    'import importlib.util,json,sys;s=importlib.util.spec_from_file_location("p",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(json.dumps(m.CONFIG))',
    file], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(read), config);
});

test('account times with microseconds, space or short offsets are read the same way in every browser', () => {
  const at = Date.parse('2026-12-16T02:56:02.123Z');
  assert.equal(timestamp('2026-12-16T02:56:02.123456+00:00'), at);
  assert.equal(timestamp('2026-12-16 02:56:02.123456+00'), at);
  assert.equal(timestamp('2026-12-15T23:56:02.1234-03:00'), at);
  assert.equal(timestamp('2026-12-15T23:56:02.123-0300'), at);
  assert.equal(timestamp('2026-12-16T02:56:02.123Z'), at);
  assert.equal(timestamp('2026-12-16T02:56:02+00:00'), Date.parse('2026-12-16T02:56:02Z'));
  assert.ok(Number.isNaN(timestamp('ontem')));
  // liveView reads the microsecond form directly too.
  assert.equal(liveView(record({ state: 'printing', progress: 0.1 }, new Date(now.getTime() - 20_000).toISOString().replace('Z', '123+00:00')), now).kind,
    'printing');
});

test('a device with the clock ahead still shows the printer live once it sees a send arrive', () => {
  // The account says the send was 10 minutes "ago" for this device, but the device saw it change 15 seconds ago.
  const skewed = record({ state: 'printing', progress: 0.2 }, new Date(now.getTime() - 10 * 60_000).toISOString());
  assert.equal(liveView(skewed, now).kind, 'stale');
  assert.equal(liveView({ ...skewed, observedAt: now.getTime() - 15_000 }, now).kind, 'printing');
  assert.equal(liveView({ ...skewed, observedAt: now.getTime() - 4 * 60_000 }, now).kind, 'stale');
});

test('the time left comes from the slicer estimate in the file name when the bridge has none', () => {
  assert.equal(fileEstimate('jesus parts.obj_PLA_12h16m30s.gcode'), 12 * 3600 + 16 * 60 + 30);
  assert.equal(fileEstimate('Vaso_PETG_45m10s.gcode'), 45 * 60 + 10);
  assert.equal(fileEstimate('caixa 1d2h3m.gcode'), 26 * 3600 + 180);
  assert.equal(fileEstimate('Vaso.gcode'), null);
  assert.equal(fileEstimate('modelo_v2_20s.gcode'), null);
  const sent = new Date(now.getTime() - 20_000).toISOString();
  // 1 h 16 min 30 s printed of 12 h 16 min 30 s: 11 h left at the send, 20 s ago (10 h 59 min 40 s now).
  const view = liveView(record({ state: 'printing', file: 'jesus parts.obj_PLA_12h16m30s.gcode', progress: 0.01, printedSeconds: 3600 + 990,
    remainingSeconds: null }, sent), now);
  assert.equal(view.detail, '1% · faltam 11 h 00 min · termina amanhã às 01:00');
  // Nothing printed yet (heating): the whole estimate is left.
  assert.equal(remaining({ state: 'printing', file: 'a_2h0m0s.gcode', progress: 0, printedSeconds: 0 }), 7200);
  // The bridge's own figure wins.
  assert.equal(remaining({ state: 'printing', file: 'a_2h0m0s.gcode', remainingSeconds: 100 }), 100);
});
