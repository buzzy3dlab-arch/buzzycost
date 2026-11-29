import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Buzzy Cost | Buzzy 3D Lab',
    short_name: 'Buzzy Cost',
    description: 'Gestão e precificação de impressão 3D. Ideas in Motion.',
    lang: 'pt-BR',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#171717',
    theme_color: '#171717',
    icons: [
      { src: '/icons/buzzy-cost-orange-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/buzzy-cost-orange-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/buzzy-cost-orange-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}
