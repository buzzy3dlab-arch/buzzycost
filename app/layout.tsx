import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../src/style.css';

export const metadata: Metadata = {
  title: 'Buzzy Cost | Buzzy 3D Lab',
  description: 'Gestão e precificação de produtos de impressão 3D. Ideas in Motion.',
  icons: {
    icon: '/icons/buzzy-3d-lab-192.png',
    apple: [{ url: '/icons/buzzy-3d-lab-180.png', sizes: '180x180' }]
  },
  other: { 'apple-mobile-web-app-capable': 'yes' },
  appleWebApp: { capable: true, title: 'Buzzy Cost', statusBarStyle: 'black-translucent' }
};

export const viewport: Viewport = { themeColor: '#171717', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
