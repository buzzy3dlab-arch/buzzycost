'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Boxes, Calculator, ClipboardList, FileText, House, Receipt, Eye, EyeOff, LogOut, Menu, Package, Percent, Printer, Settings as SettingsIcon, TrendingUp, Users, X } from 'lucide-react';
import { attentionCounts, attentionItems, withLiveNotices, withRadarNotice, type AttentionItem } from '../attention';
import { findCustomer } from '../customers';
import type { Order, OrderItem, Product } from '../data';
import { text, today } from '../format';
import type { Focus, Links } from './links';
import type { ProposalSeed } from '../proposals';
import { readQuoteDraft, writeQuoteDraft, type QuoteDraft } from '../quote-draft';
import { emptyBasket, readBasket, writeBasket, type Basket } from '../basket';
import { useWorkspace } from '../use-workspace';
import { acceptDecimalComma } from '../decimal-input';
import { useAttention } from '../use-attention';
import { usePrinterLive } from '../use-printer-live';
import { liveNotices } from '../printer-live';
import { radarSummary, withRadar } from '../market-radar';
import { useMarketRadar } from '../use-market-radar';
import { PrinterLiveCards, PrinterLiveSetup } from './printer-live';
import { AttentionStrip } from './attention-strip';
import { Home } from './home';
import { UndoToast } from './undo-toast';
import { SetupGuide } from './setup-guide';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

const sectionLoading = () => <p className="panel" role="status">Carregando seção…</p>;
const Pricing = dynamic(() => import('./pricing').then(module => module.Pricing), { loading: sectionLoading });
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
const Market = dynamic(() => import('./market').then(module => module.Market), { loading: sectionLoading });

const navigation = [
  { key: 'home', icon: House, name: 'Início', group: 'main', hint: '' },
  { key: 'pricing', icon: Calculator, name: 'Calculadora', group: 'main', hint: '' },
  { key: 'orders', icon: ClipboardList, name: 'Encomendas', group: 'main', hint: '' },
  { key: 'products', icon: Package, name: 'Catálogo', group: 'main', hint: '' },
  { key: 'dashboard', icon: Receipt, name: 'Vendas', group: 'business', hint: 'Receitas, despesas e fechamento' },
  { key: 'proposals', icon: FileText, name: 'Orçamentos', group: 'business', hint: 'Propostas em PDF e aprovação' },
  { key: 'customers', icon: Users, name: 'Clientes', group: 'business', hint: 'Contatos e histórico de pedidos' },
  { key: 'supplies', icon: Boxes, name: 'Insumos', group: 'business', hint: 'Estoque e lista de compras' },
  { key: 'market', icon: TrendingUp, name: 'Mercado', group: 'business', hint: 'O que vale a pena produzir' },
  { key: 'printers', icon: Printer, name: 'Impressoras', group: 'setup', hint: 'Custo e consumo das máquinas' },
  { key: 'channels', icon: Percent, name: 'Canais de venda', group: 'setup', hint: 'Taxas da Nuvemshop e outros canais' },
  { key: 'settings', icon: SettingsIcon, name: 'Configurações', group: 'setup', hint: 'Margens, imposto, backup e instalação' }
] as const;

type Page = typeof navigation[number]['key'];

const navigationGroups = [
  { id: 'main', title: '' },
  { id: 'business', title: 'Gestão' },
  { id: 'setup', title: 'Cadastros e ajustes' }
] as const;
const quickNavigation = navigation.filter(item => item.group === 'main');
const moreNavigation = navigation.filter(item => item.group !== 'main');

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
  // Money and weights typed with a comma (99,90) must not lose it.
  useEffect(() => acceptDecimalComma(), []);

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
  const [page, setPage] = useState<Page>('home');
  const [pricingVisited, setPricingVisited] = useState(false);
  const [catalogVisited, setCatalogVisited] = useState(false);
  const [menu, setMenu] = useState(false);
  const catalogScroll = useRef(0);
  const sheet = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [quote, setQuote] = useState(() => {
    const draft = readQuoteDraft(model.userId);
    const product = model.data?.products.find(item => item.id === draft?.productId) ?? null;
    return { version: 0, product, draft };
  });
  const hasDraft = useRef(Boolean(quote.draft));
  const [basket, setBasketState] = useState<Basket>(() => readBasket(model.userId));
  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const [orderEditor, setOrderEditor] = useState<{ order?: Order; product?: Product; items?: OrderItem[]; customer?: string; notes?: string } | null>(null);
  const [focus, setFocus] = useState<Record<'order' | 'customer' | 'product', Focus>>({ order: null, customer: null, product: null });
  const [profitTarget, setProfitTarget] = useState<{ id: string; piece?: number } | null>(null);
  const [proposalSeed, setProposalSeed] = useState<ProposalSeed | null>(null);
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [photoRevision, setPhotoRevision] = useState(0);
  const data = model.data!;
  const profitOrder = data.orders.find(order => order.id === profitTarget?.id);
  const proposal = data.proposals.find(item => item.id === proposalId);
  const userId = model.userId;
  const [day, setDay] = useState(today);
  const live = usePrinterLive(model.getClient, userId);
  const radar = useMarketRadar(model.getClient, userId);
  const dayAttention = useMemo(() => {
    const items = attentionItems(data.market?.length ? { ...data, market: withRadar(data.market, radar.runs) } : data, day);
    const { latest, fresh } = radarSummary(radar.runs);
    return latest && fresh.size ? withRadarNotice(items, latest.id, [...fresh]) : items;
  }, [data, day, radar.runs]);
  const attention = useMemo(() => withLiveNotices(dayAttention, liveNotices(live.records, data, live.now)),
    [dayAttention, data, live.records, live.now]);
  const { unseen, markSeen } = useAttention(attention, userId);
  const badges: Partial<Record<Page, number>> = attentionCounts(unseen);
  const moreBadge = moreNavigation.reduce((total, item) => total + (badges[item.key] ?? 0), 0);
  const setBasket = useCallback((next: Basket) => {
    setBasketState(next);
    writeBasket(userId, next);
  }, [userId]);
  const saveDraft = useCallback((draft: QuoteDraft | null) => {
    hasDraft.current = draft !== null;
    writeQuoteDraft(userId, draft);
  }, [userId]);

  useEffect(() => {
    const refreshDay = () => setDay(today());
    const timer = window.setInterval(refreshDay, 60_000);
    document.addEventListener('visibilitychange', refreshDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshDay);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    sheet.current?.querySelector<HTMLButtonElement>('button[aria-current], .more-sheet-item')?.focus({ preventScroll: true });
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenu(false);
      menuButton.current?.focus();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menu]);

  useEffect(() => {
    if (page === 'products') window.scrollTo({ top: catalogScroll.current });
  }, [page]);

  /** `keepFocus`: the move comes from a shortcut to one record. Any other move forgets it, so the page opens plain next time. */
  function navigate(next: Page, keepFocus = false) {
    setMenu(false);
    if (next === page) return;
    if (!keepFocus) setFocus(current => current.order || current.customer || current.product
      ? { order: null, customer: null, product: null } : current);
    model.setStatus({ message: '' });
    if (page === 'products') catalogScroll.current = window.scrollY;
    if (next === 'products') setCatalogVisited(true);
    else window.scrollTo({ top: 0 });
    if (next === 'pricing') setPricingVisited(true);
    setPage(next);
  }

  function visitPage(next: Page) {
    markSeen(unseen.filter(item => item.page === next));
    navigate(next);
  }

  function toggleMenu() {
    setMenu(!menu);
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

  const newPrice = () => {
    if (startQuote(null) && !basket.items.length && basket.customer) setBasket(emptyBasket());
  };
  function nextPiece() {
    saveDraft(null);
    setQuote(current => ({ version: current.version + 1, product: null, draft: null }));
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[name="grams-0"]')?.focus({ preventScroll: true }));
  }
  function point(type: keyof typeof focus, id: string, page: Page, details?: boolean) {
    setFocus(current => ({ ...current, [type]: { id, nonce: (current[type]?.nonce ?? 0) + 1, details } }));
    navigate(page, true);
  }
  const links: Links = {
    openOrder: (id, details = true) => { setProposalId(null); point('order', id, 'orders', details); },
    openCustomer: name => {
      const customer = findCustomer(data.customers, name);
      setProposalId(null);
      if (customer) point('customer', customer.id, 'customers');
      else navigate('customers');
    },
    openProduct: id => { setProposalId(null); point('product', id, 'products'); },
    openProposal: id => setProposalId(id),
    newOrder: seed => setOrderEditor(seed)
  };
  function openNotice(item: AttentionItem) {
    markSeen([item]);
    const { target } = item;
    if (target.type === 'order') links.openOrder(target.id);
    else if (target.type === 'proposal') {
      // The quote opens over its list, so closing it leaves you among the other quotes.
      navigate('proposals');
      links.openProposal(target.id);
    } else navigate(target.page);
  }

  // Being on a page is seeing its notices, however you got there; new ones that show up while you are there count too.
  useEffect(() => {
    const here = unseen.filter(item => item.page === page);
    if (here.length) markSeen(here);
    // markSeen is rebuilt every render; page and unseen are what decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, unseen]);
  const context = { data, busy: model.busy || model.loading || model.conflict, save: model.save, notify: model.setStatus };
  const reload = model.conflict && !model.loading && !model.busy ? model.reload : undefined;

  return <div className="shell">
    <a href="#main" className="skip-link">Ir para o conteúdo</a>
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Menu principal">{navigationGroups.map(group => <div key={group.id} className={`nav-group nav-group-${group.id}`}>
        {group.title && <p className="nav-group-title">{group.title}</p>}
        {navigation.filter(item => item.group === group.id).map(({ key, icon: Icon, name }) => <Button key={key}
          onClick={() => visitPage(key)} aria-current={page === key ? 'page' : undefined}><Icon aria-hidden="true" />{name}
          <Badge count={badges[key]} /></Button>)}
      </div>)}</nav>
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
        {model.undo && <UndoToast key={model.undo.version} message={model.undo.message} onUndo={() => void model.undoLast()}
          onDone={model.settleUndo} />}
        {model.conflict && <Button onClick={model.reload} className="reload-button" disabled={model.loading || model.busy}>
          {model.loading ? 'Recarregando…' : 'Recarregar dados'}
        </Button>}
        {page === 'home' && <Home day={day} orders={data.orders} supplies={data.supplies} attention={attention}
          printerLive={<PrinterLiveCards live={live} data={data} onSetup={() => navigate('printers')} />}
          onCalculate={() => navigate('pricing')} onOpen={openNotice} onOpenOrder={id => links.openOrder(id)}
          onOpenPage={visitPage} onMarkSeen={unseen.length ? () => {
            markSeen(unseen);
            model.setStatus({ message: 'Avisos marcados como vistos.' });
          } : undefined} />}
        {page === 'dashboard' && <Dashboard {...context} links={links} />}
        {pricingVisited && <div hidden={page !== 'pricing'}>
          <Pricing {...context} key={quote.version} active={page === 'pricing'} repriceProduct={quote.product}
            restoredDraft={quote.draft} onDraftChange={saveDraft}
            openPhoto={setPhotoProduct} showCatalog={() => navigate('products')}
            showPrinters={() => navigate('printers')} showSupplies={() => navigate('supplies')} newPrice={newPrice} createProposal={setProposalSeed}
            createOrder={(product, customer) => setOrderEditor({ product, customer })} openProposal={links.openProposal}
            basket={basket} onBasket={setBasket} nextPiece={nextPiece}
            createBasketOrder={(items, customer) => setOrderEditor({ items, customer })}
            notice={<AttentionStrip items={unseen} onOpen={openNotice} onShowAll={() => navigate('home')} />}
            footer={<SetupGuide {...context} open={navigate} />} />
        </div>}
        {catalogVisited && <div hidden={page !== 'products'}>
          <Catalog {...context} active={page === 'products'} openPhoto={setPhotoProduct} readPhotos={model.readCatalogPhotos}
            photoRevision={photoRevision} newPrice={newPrice} recalculate={startQuote} reload={reload}
            removePhoto={productId => model.writePhoto(productId, null)} focus={focus.product}
            createOrder={product => setOrderEditor({ product })} createProposal={setProposalSeed} />
        </div>}
        {page === 'orders' && <Orders {...context} readPhotos={model.readCatalogPhotos} focus={focus.order} links={links}
          printerLive={<PrinterLiveCards live={live} data={data} compact onSetup={() => navigate('printers')} />}
          onNew={() => setOrderEditor({})} onEdit={order => setOrderEditor({ order })} onProfit={(id, piece) => setProfitTarget({ id, piece })} />}
        {page === 'proposals' && <Proposals proposals={data.proposals}
          onOpen={setProposalId} onCalculate={() => navigate('pricing')} />}
        {page === 'supplies' && <Supplies {...context} reload={reload} />}
        {page === 'market' && <Market {...context} radar={radar} day={day} reload={reload} links={links} onCalculate={() => navigate('pricing')} />}
        {page === 'customers' && <Customers {...context} reload={reload} focus={focus.customer} links={links} />}
        {(page === 'printers' || page === 'channels') &&
          <Registry key={page} {...context} kind={page} live={page === 'printers' ? data.printers.filter(printer => !printer.archived)
            .map(printer => <PrinterLiveSetup key={printer.id} printer={printer} live={live} data={data} />) : null} />}
        {page === 'settings' && <Settings {...context} installApp={installApp} readPhotos={model.readCatalogPhotos}
          autoBackups={model.autoBackups} restoreAutoBackup={model.restoreAutoBackup}
          onPhotosRestored={() => setPhotoRevision(revision => revision + 1)} />}
        {photoProduct && <ProductPhoto key={photoProduct.id} product={photoProduct}
          read={model.readPhoto} write={writePhoto} onClose={() => setPhotoProduct(null)} />}
        {orderEditor && <OrderDialog {...context} {...orderEditor} onClose={() => setOrderEditor(null)}
          onCreated={id => {
            if (orderEditor.items && basket.items.length) setBasket(emptyBasket(basket.customer));
            if (page !== 'orders') links.openOrder(id, false);
          }} reload={reload} />}
        {profitOrder && <OrderProfitDialog key={profitOrder.id} {...context} order={profitOrder} piece={profitTarget?.piece}
          onClose={() => setProfitTarget(null)}
          reload={reload} />}
        {proposalSeed && <ProposalEditor {...context} seed={proposalSeed} reload={reload} onClose={() => setProposalSeed(null)}
          onSaved={id => {
            setProposalSeed(null);
            setProposalId(id);
            navigate('proposals');
          }} />}
        {proposal && <ProposalDetail key={proposal.id} {...context} proposal={proposal} reload={reload} readPhotos={model.readCatalogPhotos}
          links={links}
          onClose={() => setProposalId(null)} />}
      </main>
    </div>
    {menu && <div className="more-backdrop" onClick={() => setMenu(false)} aria-hidden="true" />}
    {menu && <div ref={sheet} className="more-sheet" id="more-menu" role="dialog" aria-modal="true" aria-labelledby="more-menu-title">
      <div className="more-sheet-head">
        <h2 id="more-menu-title">Mais opções</h2>
        <Button size="small" aria-label="Fechar menu" onClick={() => { setMenu(false); menuButton.current?.focus(); }}>
          <X aria-hidden="true" /></Button>
      </div>
      {navigationGroups.filter(group => group.id !== 'main').map(group => <section key={group.id} aria-label={group.title}>
        <p className="nav-group-title">{group.title}</p>
        <div className="more-sheet-grid">
          {moreNavigation.filter(item => item.group === group.id).map(({ key, icon: Icon, name, hint }) => <Button key={key}
            className="more-sheet-item" onClick={() => visitPage(key)} aria-current={page === key ? 'page' : undefined}>
            <span className="more-sheet-icon"><Icon aria-hidden="true" /></span>
            <span><strong>{name}</strong><small>{hint}</small></span><Badge count={badges[key]} />
          </Button>)}
        </div>
      </section>)}
    </div>}
    <nav className="mobile-tabs" aria-label="Atalhos">
      {quickNavigation.map(({ key, icon: Icon, name }) => <Button key={key}
        onClick={() => visitPage(key)} aria-current={page === key && !menu ? 'page' : undefined}>
        <span className="tab-icon"><Icon aria-hidden="true" /><Badge count={badges[key]} /></span>{name}</Button>)}
      <Button ref={menuButton} aria-expanded={menu} aria-controls="more-menu" onClick={toggleMenu}
        aria-current={menu || moreNavigation.some(item => item.key === page) ? 'page' : undefined}>
        <span className="tab-icon"><Menu aria-hidden="true" /><Badge count={moreBadge} /></span>Mais</Button>
    </nav>
  </div>;
}

function Badge({ count }: { count?: number }) {
  if (!count) return null;
  return <span className="nav-badge" aria-label={`${count} ${count === 1 ? 'aviso novo' : 'avisos novos'}`}>{count > 9 ? '9+' : count}</span>;
}
