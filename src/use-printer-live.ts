'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { newBridgeKey, parseLiveStatus, timestamp, type LiveRecord } from './printer-live';

/** Printers with a bridge: the list, 'demo' without an account, 'unavailable' when the tables are missing. */
export type Bridges = { printerId: string; createdAt: string }[] | 'loading' | 'demo' | 'unavailable';

const POLL_MS = 10_000;
const missingTable = (code?: string) => code === 'PGRST205' || code === '42P01' || code === 'PGRST202';

/** Live status of the printers sent by the bridge, read every few seconds while the app is on screen. */
export function usePrinterLive(getClient: () => SupabaseClient | null, userId: string | null) {
  const [records, setRecords] = useState<LiveRecord[]>([]);
  const [bridges, setBridges] = useState<Bridges>(userId ? 'loading' : 'demo');
  const [now, setNow] = useState(() => new Date());
  /** Why the last read failed, in the account's words, to show in Impressoras. */
  const [problem, setProblem] = useState<string | null>(null);
  /** Per printer: the last send seen and when this device saw it change. */
  const seen = useRef(new Map<string, { updatedAt: string; at?: number }>());
  const current = useRef(userId);
  current.current = userId;

  const load = useCallback(async () => {
    const client = getClient();
    if (!client || !userId) return;
    const [linked, statuses] = await Promise.all([
      client.from('buzzy_printer_bridges').select('printer_id,created_at').eq('user_id', userId),
      client.from('buzzy_printer_status').select('printer_id,status,updated_at').eq('user_id', userId)
    ]);
    if (current.current !== userId) return;
    if (linked.error || statuses.error) {
      const error = linked.error ?? statuses.error!;
      if (missingTable(linked.error?.code) || missingTable(statuses.error?.code)) setBridges('unavailable');
      else setProblem(`${error.message || 'erro desconhecido'}${error.code ? ` (código ${error.code})` : ''}`);
      return;
    }
    setProblem(null);
    const at = Date.now();
    setBridges(linked.data.map(row => ({ printerId: String(row.printer_id), createdAt: String(row.created_at) })));
    setRecords(statuses.data.flatMap(row => {
      const status = parseLiveStatus(row.status);
      const printerId = String(row.printer_id);
      const updatedAt = String(row.updated_at);
      const before = seen.current.get(printerId);
      // The first read may be old news; a change seen afterwards is a send that just arrived.
      const observed = !before ? undefined : before.updatedAt === updatedAt ? before.at : at;
      seen.current.set(printerId, { updatedAt, at: observed });
      if (!status) {
        setProblem('A ponte enviou um status que o app não entendeu. Baixe a ponte de novo.');
        return [];
      }
      const sent = timestamp(updatedAt);
      return [{ printerId, status, updatedAt: Number.isFinite(sent) ? new Date(sent).toISOString() : updatedAt, observedAt: observed }];
    }));
    setNow(new Date());
  }, [getClient, userId]);

  const watching = Array.isArray(bridges) && bridges.length > 0;
  useEffect(() => {
    if (!userId) return;
    void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    // Without a bridge there is nothing to follow: only the first read, and again when one is connected.
    const timer = watching ? window.setInterval(refresh, POLL_MS) : undefined;
    const clock = window.setInterval(() => setNow(new Date()), 30_000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
      window.clearInterval(clock);
    };
  }, [load, userId, watching]);

  /** Creates the key of a new bridge for a printer; the previous bridge of that printer stops working. */
  async function connect(printerId: string) {
    const client = getClient();
    if (!client || !userId) throw new Error('Entre na sua conta para conectar a impressora.');
    const { token, hash } = await newBridgeKey();
    const { error } = await client.from('buzzy_printer_bridges').insert({ token_hash: hash, user_id: userId, printer_id: printerId });
    if (error) throw new Error(missingTable(error.code)
      ? 'Aplique no Supabase a migração da impressora em tempo real antes de conectar.'
      : 'Não foi possível criar a ponte. Tente novamente.');
    await load();
    return token;
  }

  /** Turns off the bridge of a printer and clears its last status. */
  async function disconnect(printerId: string) {
    const client = getClient();
    if (!client || !userId) return;
    const [a, b] = await Promise.all([
      client.from('buzzy_printer_bridges').delete().eq('user_id', userId).eq('printer_id', printerId),
      client.from('buzzy_printer_status').delete().eq('user_id', userId).eq('printer_id', printerId)
    ]);
    if (a.error || b.error) throw new Error('Não foi possível desconectar. Tente novamente.');
    await load();
  }

  return { records, bridges, now, problem, connect, disconnect, reload: load };
}

export type PrinterLive = ReturnType<typeof usePrinterLive>;
