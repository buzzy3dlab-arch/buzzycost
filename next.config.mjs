const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL deve conter a URL HTTPS do projeto.');
}
if (key && !/^sb_publishable_[\w-]+$/.test(key)) {
  throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY deve conter somente uma chave publicável.');
}
if (Boolean(url) !== Boolean(key) || (process.env.VERCEL_ENV === 'production' && !key)) {
  throw new Error('Configure as duas variáveis públicas do Supabase.');
}

export default { output: 'export', poweredByHeader: false };
