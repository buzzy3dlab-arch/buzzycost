import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (Object.keys(env).some(key => key.startsWith('VITE_') && key !== 'VITE_SUPABASE_URL' && key !== 'VITE_SUPABASE_PUBLISHABLE_KEY')) {
    throw new Error('Use apenas as variáveis públicas documentadas com o prefixo VITE_.');
  }
  if (env.VITE_SUPABASE_PUBLISHABLE_KEY && !/^sb_publishable_[\w-]+$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY deve conter uma chave sb_publishable_ do Supabase.');
  }
  if (env.VITE_SUPABASE_URL && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(env.VITE_SUPABASE_URL)) {
    throw new Error('VITE_SUPABASE_URL deve conter a URL HTTPS do projeto Supabase.');
  }
  return {};
});
