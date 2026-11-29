import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../src/style.css';

export const metadata: Metadata = {
  title: 'Buzzy Cost | Buzzy 3D Lab',
  description: 'Gestão e precificação de produtos de impressão 3D. Ideas in Motion.'
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
