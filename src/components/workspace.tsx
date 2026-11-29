'use client';

import { useEffect, useState } from 'react';
import { Box, Calculator, LayoutDashboard, Layers, LogOut, Menu, Package, Percent, Printer, Settings as SettingsIcon, Warehouse } from 'lucide-react';
import type { Product } from '../data';
import { text } from '../format';
import { useWorkspace } from '../use-workspace';
import { Catalog } from './catalog';
import { Dashboard } from './dashboard';
import { Pricing } from './pricing';
import { Registry } from './registry';
import { Settings } from './settings';
import { Stock } from './stock';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

const navigation = [
  { key: 'dashboard', icon: LayoutDashboard, name: 'Visão geral' },
  { key: 'pricing', icon: Calculator, name: 'Calculadora' },
  { key: 'products', icon: Package, name: 'Catálogo' },
  { key: 'stock', icon: Warehouse, name: 'Estoque' },
  { key: 'printers', icon: Printer, name: 'Impressoras' },
  { key: 'filaments', icon: Layers, name: 'Filamentos' },
  { key: 'channels', icon: Percent, name: 'Canais de venda' },
  { key: 'settings', icon: SettingsIcon, name: 'Configurações' }
] as const;

type Page = typeof navigation[number]['key'];

function Brand() {
  return <div className="brand"><span className="brand-icon"><Box aria-hidden="true" /></span>
    <span>Buzzy<strong>Cost</strong><small>BUZZY 3D LAB</small></span>
  </div>;
}

export function Workspace() {
  const model = useWorkspace();
  return model.data
    ? <Shell key={model.userId ?? 'demo'} model={model} />
    : <main className="auth"><section className="panel auth-card">
      <Brand />
      <h1>{model.loading ? 'Carregando…' : 'Acesse seu espaço'}</h1>
      <p className="brand-slogan">Ideas in Motion</p>
      <p>Gestão e precificação de impressão 3D.</p>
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
    </section></main>;
}

function Status({ model }: { model: ReturnType<typeof useWorkspace> }) {
  return <div className={model.status.error ? 'status error' : 'status'} role="status">{model.status.message}</div>;
}

function Shell({ model }: { model: ReturnType<typeof useWorkspace> }) {
  const [page, setPage] = useState<Page>('dashboard');
  const [menu, setMenu] = useState(false);
  const [product, setProduct] = useState<Product | null>(null);
  const data = model.data!;

  useEffect(() => { document.querySelector<HTMLElement>('#main h1')?.focus(); }, [page]);

  function navigate(next: Page) {
    model.setStatus({ message: '' });
    setProduct(null);
    setPage(next);
    setMenu(false);
  }

  const newPrice = () => navigate('pricing');
  const context = { data, busy: model.busy || model.conflict, save: model.save, notify: model.setStatus };

  return <div className="shell">
    <a href="#main" className="skip-link">Ir para o conteúdo</a>
    <aside className={menu ? 'sidebar open' : 'sidebar'} id="sidebar">
      <Brand />
      <nav aria-label="Menu principal">{navigation.map(({ key, icon: Icon, name }) => <Button key={key}
        onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}><Icon aria-hidden="true" />{name}</Button>)}</nav>
      <div className="sidebar-bottom"><strong>Ideas in Motion</strong><span>Buzzy 3D Lab</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <Button className="mobile" aria-expanded={menu} aria-controls="sidebar" onClick={() => setMenu(!menu)}><Menu /> Menu</Button>
        <span>Buzzy 3D Lab</span>
        <div className="row">
          <Tag neutral>{model.userId ? 'Conta conectada' : 'Sessão temporária'}</Tag>
          <Button onClick={() => void model.logout()} disabled={model.busy}><LogOut /> Sair</Button>
        </div>
      </header>
      <main className="content" id="main" tabIndex={-1}>
        <Status model={model} />
        {model.conflict && <Button onClick={model.reload} className="reload-button">Recarregar dados</Button>}
        {page === 'dashboard' && <Dashboard {...context} initialProduct={product} newPrice={newPrice} />}
        {page === 'pricing' && <Pricing {...context} showCatalog={() => setPage('products')} />}
        {page === 'products' && <Catalog {...context} newPrice={newPrice} sell={item => {
          setProduct(item);
          setPage('dashboard');
        }} />}
        {page === 'stock' && <Stock {...context} />}
        {(page === 'printers' || page === 'filaments' || page === 'channels') &&
          <Registry key={page} {...context} kind={page} />}
        {page === 'settings' && <Settings {...context} />}
      </main>
    </div>
  </div>;
}
