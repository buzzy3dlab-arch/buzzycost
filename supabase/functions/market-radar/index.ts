import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { MAX_FAVORITES, radarRequest, radarUsage, readRadar, type Favorite } from './core.ts';

// The free plan stops a function at 150 s: give up a little before, in time to record it.
const TIMEOUT_MS = 135_000;
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (status: number, body: unknown) => Response.json(body, { status, headers });

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function research(userId: string, run: number) {
  const finish = async (values: Record<string, unknown>) => {
    const { error } = await admin.from('buzzy_market_radar').update(values).eq('id', run);
    if (error) console.error('radar: could not record the run', run, error.message);
  };
  let usage: ReturnType<typeof radarUsage> | undefined;
  try {
    const [account, last] = await Promise.all([
      admin.from('buzzy_data').select('market:data->market').eq('user_id', userId).maybeSingle(),
      admin.from('buzzy_market_radar').select('result').eq('user_id', userId).eq('status', 'done').order('id', { ascending: false }).limit(1).maybeSingle()
    ]);
    if (account.error || last.error) throw new Error('Não foi possível ler os favoritos da conta.');
    const market = Array.isArray(account.data?.market) ? account.data.market : [];
    const favorites: Favorite[] = market.filter((item: { stage?: string }) => item.stage !== 'dropped').slice(-MAX_FAVORITES)
      .map((item: Favorite) => ({ id: item.id, name: item.name }));
    const previous = (last.data?.result?.trends ?? []).map((trend: { name: string }) => trend.name);
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const model = Deno.env.get('OPENAI_MODEL') || 'gpt-6-luna';
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const ask = (photos: boolean) => fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}` },
      body: JSON.stringify(radarRequest(model, favorites, previous, day, photos))
    });
    let response = await ask(true);
    if (response.status === 400) {
      // Refused before any search, so not charged: a model without picture search still finds the products.
      console.error('radar: OpenAI refused the request with pictures', (await response.text()).slice(0, 500));
      response = await ask(false);
    }
    if (!response.ok) {
      console.error('radar: OpenAI', response.status, (await response.text()).slice(0, 500));
      throw new Error(response.status === 401 ? 'A OpenAI recusou a chave. Confira OPENAI_API_KEY no Supabase.'
        : response.status === 429 ? 'A conta da OpenAI está sem crédito ou no limite de uso.' : `A OpenAI respondeu com erro ${response.status}.`);
    }
    const answer = await response.json();
    usage = radarUsage(answer, model);
    const result = { ...readRadar(answer, favorites, day), usage };
    await finish(result.trends.length ? { status: 'done', result }
      : { status: 'failed', result, error: 'A IA não trouxe nenhum produto com prova verificável.' });
  } catch (error) {
    const slow = error instanceof DOMException && error.name === 'TimeoutError';
    console.error('radar: run failed', run, error);
    // A search with an answer that is no good was charged all the same.
    await finish({ status: 'failed', ...(usage ? { result: { usage } } : {}), error: slow ? 'A pesquisa demorou demais.' : error instanceof Error ? error.message.slice(0, 300) : 'Erro desconhecido.' });
  }
}

/** Reserves a run within the monthly limit; the database decides, so two requests never start two searches. */
async function start(userId: string) {
  const { data, error } = await admin.rpc('buzzy_market_radar_claim', { target: userId });
  if (error) throw error;
  if (typeof data?.id !== 'number') return data?.refused as string ?? 'refused';
  EdgeRuntime.waitUntil(research(userId, data.id));
  return null;
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return reply(405, { reason: 'method' });
  try {
    if (!Deno.env.get('OPENAI_API_KEY')) return reply(503, { reason: 'key' });
    const cron = request.headers.get('x-radar-secret');
    if (cron !== null) {
      const check = await admin.rpc('buzzy_market_radar_is_schedule', { secret: cron });
      if (check.error) throw check.error;
      if (check.data !== true) return reply(401, { reason: 'auth' });
      const { data, error } = await admin.from('buzzy_market_radar_access').select('user_id').eq('weekly', true).limit(5);
      if (error) throw error;
      const results = await Promise.all(data.map(({ user_id }) => start(user_id)));
      return reply(202, { started: results.filter(result => result === null).length });
    }
    const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
    const { data } = token ? await admin.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return reply(401, { reason: 'auth' });
    const refused = await start(data.user.id);
    return refused ? reply(409, { reason: refused }) : reply(202, { started: 1 });
  } catch (error) {
    console.error('radar: request failed', error);
    return reply(500, { reason: 'error' });
  }
});
