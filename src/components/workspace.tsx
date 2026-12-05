'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Boxes, Calculator, ClipboardList, FileText, Receipt, Eye, EyeOff, LogOut, Menu, Package, Percent, Printer, Settings as SettingsIcon, Users } from 'lucide-react';
import type { Order, Product } from '../data';
import { text } from '../format';
import type { ProposalSeed } from '../proposals';
import { readQuoteDraft, writeQuoteDraft, type QuoteDraft } from '../quote-draft';
import { useWorkspace } from '../use-workspace';
import { Pricing } from './pricing';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

const sectionLoading = () => <p className="panel" role="status">Carregando seção…</p>;
const ProductPhoto = dynamic(() => import('./product-photo').then(module => module.ProductPhoto));
const Catalog = dynamic(() => import('./catalog').then(module => module.Catalog), { loading: sectionLoading });
const Orders = dynamic(() => import('./orders').then(module => module.Orders), { loading: sectionLoading });
const OrderDialog = dynamic(() => import('./order-dialog').then(module => module.OrderDialog));
const OrderProfitDialog = dynamic(() => import('./order-profit-dialog').then(module => module.OrderProfitDialog));
const Proposals = dynamic(() => import('./proposals').then(module => module.Proposals), { loading: sectionLoading });
const ProposalEditor = dynamic(() => import('./proposal-dialogs').then(module => module.ProposalEditor));
const ProposalDetail = dynamic(() => import('./proposal-dialogs').then(module => module.ProposalDetail));
const Dashboard = dynamic(() => import('./dashboard').then(module => module.Dashboard), { loading: sectionLoading });
const Registry = dynamic(() => import('./registry').then(module => module.Registry), { loading: sectionLoading });
const Settings = dynamic(() => import('./settings').then(module => module.Settings), { loading: sectionLoading });
const Customers = dynamic(() => import('./customers').then(module => module.Customers), { loading: sectionLoading });
const Supplies = dynamic(() => import('./supplies').then(module => module.Supplies), { loading: sectionLoading });

const navigation = [
  { key: 'pricing', icon: Calculator, name: 'Calculadora' },
  { key: 'products', icon: Package, name: 'Catálogo' },
  { key: 'orders', icon: ClipboardList, name: 'Encomendas' },
  { key: 'proposals', icon: FileText, name: 'Orçamentos' },
  { key: 'customers', icon: Users, name: 'Clientes' },
  { key: 'supplies', icon: Boxes, name: 'Insumos' },
  { key: 'printers', icon: Printer, name: 'Impressoras' },
  { key: 'channels', icon: Percent, name: 'Canais de venda' },
  { key: 'settings', icon: SettingsIcon, name: 'Configurações' },
  { key: 'dashboard', icon: Receipt, name: 'Vendas' }
] as const;

type Page = typeof navigation[number]['key'];

const quickNavigation = navigation.filter(item =>
  item.key === 'pricing' || item.key === 'products' || item.key === 'orders');

type InstallPrompt = Event & { prompt: () => Promise<unknown> };

function useInstallApp() {
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    function offer(event: Event) {
      const prompt = event as InstallPrompt;
      if (typeof prompt.prompt !== 'function') return;
      event.preventDefault();
      setInstallPrompt(prompt);
    }
    const clear = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', clear);
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', clear);
    };
  }, []);

  return installPrompt ? async () => {
    setInstallPrompt(null);
    try {
      await installPrompt.prompt();
    } catch {
      // Keep the browser's manual installation steps available in Settings.
    }
  } : undefined;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={compact ? 'brand brand--compact' : 'brand'}>
    {!compact && <img className="brand-logo" src="/brand/buzzy-3d-lab-branco.png"
      width={2048} height={811} alt="Buzzy 3D Lab — Ideas in Motion" />}
    <span className="brand-product">Buzzy <strong>Cost</strong></span>
  </div>;
}

export function Workspace() {
  const model = useWorkspace();
  const installApp = useInstallApp();
  const [showPassword, setShowPassword] = useState(false);
  return model.data
    ? <Shell key={model.userId ?? 'demo'} model={model} installApp={installApp} />
    : <main className="auth"><div className="auth-layout">
      <aside className="auth-brand">
        <Brand />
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
          setShowPassword(false);
          await model.login(text(values, 'email'), String(values.get('password') ?? ''));
        })}>
          <Field label="E-mail" name="email" type="email" autoComplete="email" required />
          <div className="password-field">
            <Field id="login-password" label="Senha" name="password" type={showPassword ? 'text' : 'password'}
              autoComplete="current-password" required />
            <Button aria-controls="login-password" onClick={() => setShowPassword(current => !current)}>
              {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            </Button>
          </div>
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

function Shell({ model, installApp }: { model: ReturnType<typeof useWorkspace>; installApp?: () => Promise<void> }) {
  const [page, setPage] = useState<Page>('pricing');
  const [catalogVisited, setCatalogVisited] = useState(false);
  const [menu, setMenu] = useState(false);
  const catalogScroll = useRef(0);
  const sidebar = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [quote, setQuote] = useState(() => {
    const draft = readQuoteDraft(model.userId);
    const product = model.data?.products.find(item => item.id === draft?.productId) ?? null;
    return { version: 0, product, draft };
  });
  const hasDraft = useRef(Boolean(quote.draft));
  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const [orderEditor, setOrderEditor] = useState<{ order?: Order; product?: Product } | null>(null);
  const [profitOrderId, setProfitOrderId] = useState<string | null>(null);
  const [proposalSeed, setProposalSeed] = useState<ProposalSeed | null>(null);
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [photoRevision, setPhotoRevision] = useState(0);
  const data = model.data!;
  const profitOrder = data.orders.find(order => order.id === profitOrderId);
  const proposal = data.proposals.find(item => item.id === proposalId);
  const userId = model.userId;
  const saveDraft = useCallback((draft: QuoteDraft | null) => {
    hasDraft.current = draft !== null;
    writeQuoteDraft(userId, draft);
  }, [userId]);

  useEffect(() => {
    if (menu) sidebar.current?.querySelector<HTMLButtonElement>('button[aria-current]')?.focus({ preventScroll: true });
  }, [menu]);

  useEffect(() => {
    if (page === 'products') window.scrollTo({ top: catalogScroll.current });
  }, [page]);

  function navigate(next: Page) {
    setMenu(false);
    if (next === page) return;
    model.setStatus({ message: '' });
    if (page === 'products') catalogScroll.current = window.scrollY;
    if (next === 'products') setCatalogVisited(true);
    else window.scrollTo({ top: 0 });
    setPage(next);
  }

  function toggleMenu() {
    setMenu(!menu);
    if (!menu) window.scrollTo({ top: 0 });
  }

  function startQuote(product: Product | null) {
    if (hasDraft.current && !window.confirm('Descartar o rascunho atual da calculadora?')) return false;
    saveDraft(null);
    setQuote(current => ({ version: current.version + 1, product, draft: null }));
    if (page === 'pricing') window.scrollTo({ top: 0 });
    navigate('pricing');
    return true;
  }

  const writePhoto = async (productId: string, image: string | null) => {
    await model.writePhoto(productId, image);
    setPhotoRevision(revision => revision + 1);
  };

  const newPrice = () => startQuote(null);
  const context = { data, busy: model.busy || model.loading || model.conflict, save: model.save, notify: model.setStatus };
  const reload = model.conflict && !model.loading && !model.busy ? model.reload : undefined;

  return <div className="shell">
    <a href="#main" className="skip-link">Ir para o conteúdo</a>
    <aside ref={sidebar} className={menu ? 'sidebar open' : 'sidebar'} id="sidebar"
      onKeyDown={event => {
        if (event.key === 'Escape' && menu) {
          setMenu(false);
          menuButton.current?.focus();
        }
      }}>
      <Brand />
      <nav aria-label="Menu principal">{navigation.map(({ key, icon: Icon, name }) => <Button key={key}
        className={key === 'dashboard' ? 'nav-sales' : undefined}
        onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}><Icon aria-hidden="true" />{name}</Button>)}</nav>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <Brand compact />
        <div className="row">
          <Tag neutral>{model.userId ? 'Conta conectada' : 'Sessão temporária'}</Tag>
          <Button onClick={() => void model.logout()} disabled={model.busy}><LogOut /> Sair</Button>
        </div>
      </header>
      <main className="content" id="main" tabIndex={-1}>
        <Status model={model} />
        {model.conflict && <Button onClick={model.reload} className="reload-button" disabled={model.loading || model.busy}>
          {model.loading ? 'Recarregando…' : 'Recarregar dados'}
        </Button>}
        {page === 'dashboard' && <Dashboard {...context} newPrice={newPrice} />}
        <div hidden={page !== 'pricing'}>
          <Pricing {...context} key={quote.version} active={page === 'pricing'} repriceProduct={quote.product}
            restoredDraft={quote.draft} onDraftChange={saveDraft}
            openPhoto={setPhotoProduct} showCatalog={() => navigate('products')}
            showPrinters={() => navigate('printers')} showSupplies={() => navigate('supplies')} newPrice={newPrice} createProposal={setProposalSeed} />
        </div>
        {catalogVisited && <div hidden={page !== 'products'}>
          <Catalog {...context} active={page === 'products'} openPhoto={setPhotoProduct} readPhotos={model.readCatalogPhotos}
            photoRevision={photoRevision} newPrice={newPrice} recalculate={startQuote} reload={reload}
            removePhoto={productId => model.writePhoto(productId, null)}
            createOrder={product => setOrderEditor({ product })} createProposal={setProposalSeed} />
        </div>}
        {page === 'orders' && <Orders {...context} readPhotos={model.readCatalogPhotos}
          onNew={() => setOrderEditor({})} onEdit={order => setOrderEditor({ order })} onProfit={setProfitOrderId} />}
        {page === 'proposals' && <Proposals proposals={data.proposals}
          onOpen={setProposalId} onCalculate={() => navigate('pricing')} />}
        {page === 'supplies' && <Supplies {...context} reload={reload} />}
        {page === 'customers' && <Customers {...context} reload={reload} />}
        {(page === 'printers' || page === 'channels') &&
          <Registry key={page} {...context} kind={page} />}
        {page === 'settings' && <Settings {...context} installApp={installApp} readPhotos={model.readCatalogPhotos}
          onPhotosRestored={() => setPhotoRevision(revision => revision + 1)} />}
        {photoProduct && <ProductPhoto key={photoProduct.id} product={photoProduct}
          read={model.readPhoto} write={writePhoto} onClose={() => setPhotoProduct(null)} />}
        {orderEditor && <OrderDialog {...context} {...orderEditor} onClose={() => setOrderEditor(null)}
          reload={reload} />}
        {profitOrder && <OrderProfitDialog key={profitOrder.id} {...context} order={profitOrder} onClose={() => setProfitOrderId(null)}
          reload={reload} />}
        {proposalSeed && <ProposalEditor {...context} seed={proposalSeed} reload={reload} onClose={() => setProposalSeed(null)}
          onSaved={id => {
            setProposalSeed(null);
            setProposalId(id);
            navigate('proposals');
          }} />}
        {proposal && <ProposalDetail key={proposal.id} {...context} proposal={proposal} reload={reload} readPhotos={model.readCatalogPhotos}
          onClose={() => setProposalId(null)} onViewOrders={() => {
            setProposalId(null);
            navigate('orders');
          }} />}
      </main>
    </div>
    <nav className="mobile-tabs" aria-label="Atalhos">
      {quickNavigation.map(({ key, icon: Icon, name }) => <Button key={key}
        onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}><Icon aria-hidden="true" />{name}</Button>)}
      <Button ref={menuButton} aria-expanded={menu} aria-controls="sidebar" onClick={toggleMenu}><Menu aria-hidden="true" />Mais</Button>
    </nav>
  </div>;
}
