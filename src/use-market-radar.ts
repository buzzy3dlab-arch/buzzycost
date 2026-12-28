'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseRadarRun, type RadarRun } from './market-radar';

/** 'demo' without an account; 'unavailable' when the table is missing in Supabase. */
export type RadarState = 'demo' | 'loading' | 'ready' | 'unavailable' | 'error';
const missingTable = (code?: string) => code === 'PGRST205' || code === '42P01';
const refusals: Record<string, string> = {
  key: 'Falta cadastrar a chave da OpenAI no Supabase.', access: 'Esta conta ainda não foi liberada para usar o radar.',
  running: 'Já há uma pesquisa em andamento.', limit: 'O limite de pesquisas deste mês foi atingido.', auth: 'Entre de novo na sua conta e tente outra vez.'
};

/** The searches the server did about what is selling in 3D printing. */
export function useMarketRadar(getClient: () => SupabaseClient | null, userId: string | null) {
  const [runs, setRuns] = useState<RadarRun[]>([]);
  const [state, setState] = useState<RadarState>(userId ? 'loading' : 'demo');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = useCallback(async () => {
    const client = getClient();
    if (!client || !userId) return;
    const { data, error } = await client.from('buzzy_market_radar').select('id,created_at,status,result,error')
      .eq('user_id', userId).order('id', { ascending: false }).limit(15);
    if (!mounted.current) return;
    if (error) return setState(missingTable(error.code) ? 'unavailable' : 'error');
    setRuns(data.flatMap(row => parseRadarRun(row) ?? []));
    setState('ready');
  }, [getClient, userId]);

  const running = runs[0]?.status === 'running';
  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    const timer = running ? window.setInterval(refresh, 8000) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [load, running]);

  /** Asks for a search now. Returns why it did not start, or null. */
  async function search(): Promise<string | null> {
    const client = getClient();
    if (!client || !userId) return 'Entre na sua conta para usar o radar.';
    const { error } = await client.functions.invoke('market-radar', { method: 'POST' });
    if (error) {
      const response: unknown = (error as { context?: unknown }).context;
      const reason = response instanceof Response ? (await response.json().catch(() => null))?.reason : undefined;
      await load();
      return refusals[reason] ?? 'Não foi possível iniciar a pesquisa. Confira se a função market-radar foi publicada no Supabase.';
    }
    await load();
    return null;
  }

  return { runs, state, search };
}
export type MarketRadar = ReturnType<typeof useMarketRadar>;
