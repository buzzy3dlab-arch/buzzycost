'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Calculator, LayoutDashboard, LogOut, Menu, Package, Percent, Printer, Settings as SettingsIcon } from 'lucide-react';
import type { Product } from '../data';
import { text } from '../format';
import { useWorkspace } from '../use-workspace';
import { Dashboard } from './dashboard';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

const sectionLoading = () => <p className="panel" role="status">Carregando seção…</p>;
const ProductPhoto = dynamic(() => import('./product-photo').then(module => module.ProductPhoto));
const Catalog = dynamic(() => import('./catalog').then(module => module.Catalog), { loading: sectionLoading });
const Pricing = dynamic(() => import('./pricing').then(module => module.Pricing), { loading: sectionLoading });
const Registry = dynamic(() => import('./registry').then(module => module.Registry), { loading: sectionLoading });
const Settings = dynamic(() => import('./settings').then(module => module.Settings), { loading: sectionLoading });

const navigation = [
  { key: 'dashboard', icon: LayoutDashboard, name: 'Visão geral' },
  { key: 'pricing', icon: Calculator, name: 'Calculadora' },
  { key: 'products', icon: Package, name: 'Catálogo' },
  { key: 'printers', icon: Printer, name: 'Impressoras' },
  { key: 'channels', icon: Percent, name: 'Canais de venda' },
  { key: 'settings', icon: SettingsIcon, name: 'Configurações' }
] as const;

type Page = typeof navigation[number]['key'];

const quickNavigation = navigation.filter(item =>
  item.key === 'dashboard' || item.key === 'pricing' || item.key === 'products');

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={compact ? 'brand brand--compact' : 'brand'}>
    <img className="brand-icon" src="/brand/buzzy-symbol-orange.png" width={52} height={52} alt="" />
    <div className="brand-type">
      <span className="brand-product">Buzzy <strong>Cost</strong></span>
      <span className="brand-company">Buzzy 3D Lab</span>
    </div>
  </div>;
}

export function Workspace() {
  const model = useWorkspace();
  return model.data
    ? <Shell key={model.userId ?? 'demo'} model={model} />
    : <main className="auth"><div className="auth-layout">
      <aside className="auth-brand">
        <Brand />
        <p className="brand-slogan">Ideas in Motion</p>
        <div className="brand-layers" aria-hidden="true" />
      </aside>
      <section className="panel auth-card">
        <h1>{model.loading ? 'Carregando…' : 'Acesse sua conta'}</h1>
        <p>Precificação e vendas em impressão 3D.</p>
        <Status model={model} />
        {!model.loading && (model.userId ? <div className="row">
          <Button onClick={model.reload}>Tentar novamente</Button>
          <Button onClick={() => void model.logout()} disabled={model.busy}>Sair</Button>
        </div> : model.configured ? <form onSubmit={submitData(async values => {
          await model.login(text(values, 'email'), String(values.get('password') ?? ''));
        })}>
          <Field label="E-mail" name="email" type="email" autoComplete="email" required />
          <Field label="Senha" name="password" type="password" autoComplete="current-password" required />
          <Submit busy={model.busy}>Entrar</Submit>
        </form> : <>
          <p>Configure o Supabase para persistir os dados. A demonstração usa dados temporários.</p>
          <Button variant="primary" onClick={model.startDemo}>Abrir demonstração</Button>
        </>)}
      </section>
    </div></main>;
}

function Status({ model }: { model: ReturnType<typeof useWorkspace> }) {
  return <div className={model.status.error ? 'status error' : 'status'} role="status">{model.status.message}</div>;
}

function Shell({ model }: { model: ReturnType<typeof useWorkspace> }) {
  const [page, setPage] = useState<Page>('dashboard');
  const [menu, setMenu] = useState(false);
  const [product, setProduct] = useState<Product | null>(null);
  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const data = model.data!;

  function navigate(next: Page) {
    model.setStatus({ message: '' });
    setProduct(null);
    setPage(next);
    setMenu(false);
    window.scrollTo({ top: 0 });
  }

  function toggleMenu() {
    setMenu(!menu);
    if (!menu) window.scrollTo({ top: 0 });
  }

  const newPrice = () => navigate('pricing');
  const context = { data, busy: model.busy || model.conflict, save: model.save, notify: model.setStatus };

  return <div className="shell">
    <a href="#main" className="skip-link">Ir para o conteúdo</a>
    <aside className={menu ? 'sidebar open' : 'sidebar'} id="sidebar">
      <Brand />
      <nav aria-label="Menu principal">{navigation.map(({ key, icon: Icon, name }) => <Button key={key}
        onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}><Icon aria-hidden="true" />{name}</Button>)}</nav>
      <div className="sidebar-bottom"><span>Ideas in Motion</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <Button className="mobile" aria-expanded={menu} aria-controls="sidebar" onClick={toggleMenu}><Menu /> Menu</Button>
        <Brand compact />
        <div className="row">
          <Tag neutral>{model.userId ? 'Conta conectada' : 'Sessão temporária'}</Tag>
          <Button onClick={() => void model.logout()} disabled={model.busy}><LogOut /> Sair</Button>
        </div>
      </header>
      <main className="content" id="main" tabIndex={-1}>
        <Status model={model} />
        {model.conflict && <Button onClick={model.reload} className="reload-button">Recarregar dados</Button>}
        {page === 'dashboard' && <Dashboard {...context} initialProduct={product} newPrice={newPrice} />}
        {page === 'pricing' && <Pricing {...context} openPhoto={setPhotoProduct} showCatalog={() => { setPage('products'); window.scrollTo({ top: 0 }); }} />}
        {page === 'products' && <Catalog {...context} openPhoto={setPhotoProduct} newPrice={newPrice} sell={item => {
          setProduct(item);
          setPage('dashboard');
          window.scrollTo({ top: 0 });
        }} />}
        {(page === 'printers' || page === 'channels') &&
          <Registry key={page} {...context} kind={page} />}
        {page === 'settings' && <Settings {...context} />}
        {photoProduct && <ProductPhoto key={photoProduct.id} product={photoProduct}
          read={model.readPhoto} write={model.writePhoto} onClose={() => setPhotoProduct(null)} />}
      </main>
    </div>
    <nav className="mobile-tabs" aria-label="Atalhos">
      {quickNavigation.map(({ key, icon: Icon, name }) => <Button key={key}
        onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}><Icon aria-hidden="true" />{name}</Button>)}
      <Button aria-expanded={menu} aria-controls="sidebar" onClick={toggleMenu}><Menu aria-hidden="true" />Mais</Button>
    </nav>
  </div>;
}
