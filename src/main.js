import { createClient } from '@supabase/supabase-js';
import { createIcons, LayoutDashboard, Calculator, Package, Printer, Layers, Percent, Settings,
  ArrowUpRight, Plus, Download, Wallet, LogOut, Box, Menu, X } from 'lucide';
import { calculate } from './pricing.js';
import { initial, parseData, csv } from './data.js';
import './style.css';

const icons = { LayoutDashboard, Calculator, Package, Printer, Layers, Percent, Settings,
  ArrowUpRight, Plus, Download, Wallet, LogOut, Box, Menu, X };
const root = document.querySelector('#app');
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url ?? '') && /^sb_publishable_[\w-]+$/.test(key ?? '')
  ? createClient(url, key) : null;
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format;
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format;
const csvMoney = value => Number(value.toFixed(2));
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const uid = () => crypto.randomUUID();

let data = initial();
let session = null;
let demo = false;
let loading = Boolean(supabase);
let loaded = false;
let revision = null;
let page = 'dashboard';
let editing = null;
let menu = false;
let busy = false;
let refresh = false;
let generation = 0;
let status = '';
let quote = null;
const navigation = [
  ['dashboard', 'LayoutDashboard', 'Visão geral'], ['pricing', 'Calculator', 'Calculadora'],
  ['products', 'Package', 'Catálogo'], ['printers', 'Printer', 'Impressoras'],
  ['filaments', 'Layers', 'Filamentos'], ['channels', 'Percent', 'Canais de venda'],
  ['settings', 'Settings', 'Configurações']
];
const field = (label, name, value = '', attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const numeric = (label, name, value = 0, min = 0, max = 1000000000, step = 'any') =>
  field(label, name, value, `type="number" required min="${min}" max="${max}" step="${step}"`);
const named = (label, name, value) => field(label, name, value, 'required maxlength="160"');
const option = (value, label, selected) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`;
const select = (label, name, options) => `<label>${label}<select name="${name}">${options}</select></label>`;
const button = (label, action, glyph, cls = '') => `<button type="button" class="${cls}" data-action="${action}">${glyph ? icon(glyph) : ''}${label}</button>`;
const submit = label => `<button class="primary" type="submit">${label}</button>`;
const table = (headers, rows, empty) => rows.length ? `<div class="table-scroll"><table><thead><tr>${headers.map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="empty">${empty}</p>`;
const title = (name, description, action = '') => `<div class="page-title"><div><h1>${name}</h1><p>${description}</p></div>${action}</div>`;
const tag = (label, cls = '') => `<span class="tag ${cls}">${label}</span>`;

function setStatus(message, error = false) {
  status = message;
  const el = root.querySelector('#status');
  if (el) {
    el.textContent = message;
    el.className = error ? 'status error' : 'status';
  }
}

async function loadAccount(next) {
  const current = ++generation;
  session = next;
  loading = Boolean(next);
  loaded = false;
  demo = false;
  menu = false;
  page = 'dashboard';
  editing = null;
  quote = null;
  revision = null;
  refresh = false;
  status = '';
  data = initial();
  render();
  if (!next) return;
  try {
    const { data: row, error } = await supabase.from('buzzy_data').select('data,revision')
      .eq('user_id', next.user.id).maybeSingle();
    if (current !== generation) return;
    if (error) throw error;
    if (row) {
      data = parseData(row.data);
      revision = row.revision;
    }
    loaded = true;
  } catch {
    if (current !== generation) return;
    status = 'Não foi possível ler a base. Verifique a migração e tente novamente.';
  } finally {
    if (current === generation) {
      loading = false;
      render();
    }
  }
}

async function save(next) {
  parseData(next);
  if (refresh) throw new Error('Recarregue os dados da conta antes de salvar novamente.');
  if (new TextEncoder().encode(JSON.stringify(next)).length > 1_800_000) throw new Error('A base excede o limite de armazenamento.');
  if (!demo) {
    const id = session.user.id;
    const current = generation;
    const client = supabase.from('buzzy_data');
    const result = revision === null
      ? await client.insert({ user_id: id, data: next }).select('revision').single()
      : await client.update({ data: next, revision: revision + 1 }).eq('user_id', id)
        .eq('revision', revision).select('revision').maybeSingle();
    if (current !== generation) throw new Error('A sessão foi alterada durante a operação.');
    if (result.error?.code === '23505' || (!result.error && !result.data)) {
      refresh = true;
      throw new Error('Os dados mudaram em outra sessão. Use “Recarregar dados” antes de tentar novamente.');
    }
    if (result.error) throw new Error('Não foi possível gravar os dados. Tente novamente.');
    revision = result.data.revision;
  }
  data = next;
}

function brand() {
  return `<div class="brand"><span class="brand-icon">${icon('Box')}</span><span>Buzzy<strong>Cost</strong><small>BUZZY 3D LAB</small></span></div>`;
}

function render() {
  if (!loaded && !demo) {
    root.innerHTML = `<main class="auth"><section class="panel auth-card">${brand()}<h1>${loading ? 'Carregando…' : 'Acesse seu espaço'}</h1>
      <p>Gestão e precificação de impressão 3D</p><div id="status" class="status error" role="status">${esc(status)}</div>
      ${loading ? '' : session ? `<div class="row">${button('Tentar novamente','reload')}${button('Sair','logout')}</div>` :
      supabase ? `<form data-form="login">${field('E-mail', 'email', '', 'type="email" autocomplete="email" required')}
        ${field('Senha', 'password', '', 'type="password" autocomplete="current-password" required')}
        ${submit('Entrar')}</form>` : `<p>Supabase ainda não configurado. Explore com dados temporários nesta sessão.</p>${button('Abrir demonstração', 'demo', 'ArrowUpRight', 'primary')}`}
      </section></main>`;
  } else {
    root.innerHTML = `<div class="shell">
      <aside class="sidebar ${menu ? 'open' : ''}">${brand()}
        <nav aria-label="Menu principal">${navigation.map(([id, glyph, name]) =>
          `<button data-page="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(glyph)}${name}</button>`).join('')}</nav>
        <div class="sidebar-bottom"><strong>Buzzy Cost</strong><span>Versão 2.0</span></div>
      </aside>
      <div class="workspace"><header class="topbar">${button('Menu','menu','Menu','mobile')}<span>Área de trabalho</span>
        <div class="row">${tag(demo ? 'Sessão temporária' : 'Supabase', 'neutral')}${button('Sair', 'logout', 'LogOut')}</div>
      </header>
      <main class="content" id="main"><div id="status" class="status" role="status">${esc(status)}</div>
        ${refresh ? button('Recarregar dados', 'reload') : ''}
        ${({ dashboard, pricing, products, printers: () => registry('printers'), filaments: () => registry('filaments'),
          channels: () => registry('channels'), settings })[page]()}
      </main></div></div>`;
  }
  createIcons({ icons });
}

function dashboard() {
  const totals = data.sales.reduce((sum, item) => ({
    revenue: sum.revenue + item.revenue, cost: sum.cost + item.cost, fees: sum.fees + item.fees
  }), { revenue: 0, cost: 0, fees: 0 });
  const profit = totals.revenue - totals.cost - totals.fees;
  const cards = [
    ['Wallet', 'Receita registrada', totals.revenue, 'Total das vendas lançadas'],
    ['Box', 'Custos de produção', totals.cost, 'Custos dos lotes vendidos'],
    ['Percent', 'Taxas de venda', totals.fees, 'Taxas das vendas lançadas'],
    ['ArrowUpRight', 'Lucro registrado', profit, totals.revenue ? `${decimal(profit / totals.revenue * 100)}% de margem` : 'Margem sobre as vendas']
  ];
  return title('Visão geral', 'Acompanhe as vendas e os resultados da sua produção.', button('Nova precificação', 'new-price', 'Plus', 'primary')) +
    `<div class="metrics">${cards.map(([glyph, label, value, note]) => `<article class="panel metric">
      <span class="metric-icon">${icon(glyph)}</span><p>${label}</p><strong>${money(value)}</strong><small>${note}</small></article>`).join('')}</div>
    <div class="dashboard-grid"><section class="panel"><div class="panel-head"><h2>Vendas registradas</h2>
    ${button('Registrar venda', 'sale-toggle', 'Plus')}</div>
    ${editing === 'sale' ? saleForm() : ''}
    ${table(['Data','Produto','Un.','Receita','Lucro',''], [...data.sales].sort((a,b) => b.date.localeCompare(a.date))
      .map(s => [esc(s.date.split('-').reverse().join('/')), esc(s.name), s.units, money(s.revenue), money(s.revenue-s.cost-s.fees),
        recordButton('sales', s.id, 'Excluir', 'delete')]), 'Nenhuma venda registrada. Lance uma venda para acompanhar o resultado.')}
    </section><section class="panel dashboard-settings"><h2>Parâmetros de produção</h2>
      <dl><div><dt>Energia</dt><dd>${money(data.settings.energy)} / kWh</dd></div>
      <div><dt>Margem padrão</dt><dd>${decimal(data.settings.target)}%</dd></div>
      <div><dt>Perfil</dt><dd>${esc(data.settings.profile)}</dd></div>
      <div><dt>Impressoras</dt><dd>${data.printers.length}</dd></div>
      <div><dt>Itens no catálogo</dt><dd>${data.products.length}</dd></div></dl>
      ${button('Editar parâmetros', 'settings', 'Settings')}</section></div>`;
}

function recordButton(collection, id, label, action) {
  return `<button type="button" data-action="${action}" data-collection="${collection}" data-id="${esc(id)}">${label}</button>`;
}

function saleForm() {
  return `<form data-form="sale" class="inline-form">
    ${select('Preencher pelo catálogo (opcional)', 'product', option('', 'Preenchimento manual') + data.products.map(p => option(p.id, p.name)).join(''))}
    <div class="fields">${named('Produto', 'name')}${field('Data', 'date', today(), 'type="date" required')}
      ${numeric('Unidades vendidas', 'units', 1, 1, 1000000, 1)}
      ${numeric('Receita total (R$)', 'revenue', 0, 0, 1000000000, '0.01')}
      ${numeric('Custo total (R$)', 'cost', 0, 0, 1000000000, '0.01')}
      ${numeric('Taxas totais (R$)', 'fees', 0, 0, 1000000000, '0.01')}
    </div>${submit('Salvar venda')}</form>`;
}

const registryNames = {
  printers: ['Impressoras', 'Cadastre as máquinas usadas na produção.', 'Nova impressora'],
  filaments: ['Filamentos', 'Gerencie cores e custos por quilograma.', 'Novo filamento'],
  channels: ['Canais de venda', 'Configure taxas percentuais sobre a venda e tarifas fixas por lote vendido.', 'Novo canal']
};

function registry(type) {
  const [name, description, action] = registryNames[type];
  const item = (editing && data[type].find(x => x.id === editing)) || {};
  const definitions = {
    printers: {
      headers: ['Impressora', 'Aquisição', 'Potência média', 'Vida útil', 'Base', 'Ações'],
      row: x => [esc(x.name), money(x.price), `${decimal(x.watts)} W`, `${decimal(x.life)} h`, x.estimated ? tag('Estimativa') : tag('Informado', 'neutral')],
      fields: () => numeric('Aquisição (R$)', 'price', item.price ?? 0, 0, 1000000000, '0.01') +
        numeric('Potência média (W)', 'watts', item.watts ?? 150) +
        numeric('Vida útil (h)', 'life', item.life ?? 5000, 0.01) +
        `<label class="check"><input type="checkbox" name="estimated" ${item.estimated !== false ? 'checked' : ''}> Potência ou vida útil estimada</label>`
    },
    filaments: {
      headers: ['Filamento', 'Cor', 'Preço por kg', 'Ações'],
      row: x => [esc(x.name), esc(x.color.toUpperCase()), money(x.price)],
      fields: () => numeric('Preço por kg (R$)', 'price', item.price ?? 130, 0, 1000000000, '0.01') +
        field('Cor', 'color', item.color ?? '#facc15', 'type="color"')
    },
    channels: {
      headers: ['Canal', 'Taxa percentual', 'Taxa por lote', 'Status', 'Ações'],
      row: x => [esc(x.name), `${decimal(x.fee)}%`, money(x.fixed), x.confirmed ? tag('Confirmada', 'neutral') : tag('Não confirmada')],
      fields: () => numeric('Taxa percentual (%)', 'fee', item.fee ?? 0, 0, 99.99, '0.01') +
        numeric('Taxa fixa por lote (R$)', 'fixed', item.fixed ?? 0, 0, 1000000000, '0.01') +
        `<label class="check"><input type="checkbox" name="confirmed" ${item.confirmed ? 'checked' : ''}> Taxas conferidas no canal</label>`
    }
  };
  const def = definitions[type];
  return title(name, description, button(action, 'new-record', 'Plus', 'primary')) +
    `<section class="panel">${editing ? `<form data-form="registry" class="inline-form"><h2>${item.id ? 'Editar cadastro' : action}</h2>
      <div class="fields">${named('Nome', 'name', item.name)}${def.fields()}</div>
      <div class="row">${submit('Salvar cadastro')}${button('Cancelar','cancel')}</div></form>` : ''}
    ${table(def.headers, data[type].map(x => [...def.row(x), `<div class="row">${recordButton(type, x.id, 'Editar','edit')}
      ${recordButton(type, x.id, 'Excluir','delete')}</div>`]), 'Nenhum cadastro encontrado.')}</section>`;
}

function materialRow(canRemove = false) {
  return `<div class="material-row">
    ${select('Filamento', 'filament', data.filaments.map(x => option(x.id, x.name)).join(''))}
    ${numeric('Peças e suportes (g)', 'grams', 0)}${numeric('Purga (g)', 'purge', 0)}
    ${canRemove ? button('Remover cor', 'remove-color', 'X') : ''}</div>`;
}

function pricing() {
  const ready = data.printers.length && data.filaments.length && data.channels.length;
  return title('Calculadora', 'Calcule o custo de cada cor e simule o preço por lote e por unidade.') +
    (ready ? `<div class="pricing-grid"><form class="panel" data-form="pricing">
    <h2>Dados do lote</h2><div class="fields">
      ${named('Nome do produto', 'name')}${numeric('Unidades por lote', 'units', 1, 1, 1000000, 1)}
      ${select('Impressora', 'printer', data.printers.map(x => option(x.id, x.name + (x.estimated ? ' (estimativa)' : ''))).join(''))}
      ${numeric('Tempo total de impressão (h)', 'hours', 1)}
    </div><div class="section"><div class="panel-head"><h2>Consumo por cor</h2>
      ${button('Adicionar cor', 'add-color', 'Plus')}</div>
      <p>Informe o peso total por cor no lote. Conte a purga apenas uma vez.</p>
      <div id="materials">${materialRow()}</div></div>
    <div class="section"><h2>Custos adicionais</h2><div class="fields">
      ${numeric('Mão de obra do lote (R$)', 'labor')}${numeric('Embalagem por unidade (R$)', 'packaging')}
      ${numeric('Outros custos do lote (R$)', 'extras')}${numeric('Reserva sobre custo de impressão (%)', 'waste', 0, 0, 100)}
    </div></div><div class="section"><h2>Estratégia de preço</h2><div class="fields">
      ${select('Canal', 'channel', data.channels.map(x => option(x.id, x.name + (x.confirmed ? '' : ' (taxas não confirmadas)'))).join(''))}
      ${select('Método', 'mode', option('margin', 'Margem sobre a receita') + option('markup', 'Markup sobre o custo'))}
      ${numeric('Meta (%)', 'target', data.settings.target, 0, 10000, '0.01')}
      ${numeric('Desconto previsto (%)', 'discount', 0, 0, 99.99, '0.01')}
    </div><p>O preço de tabela incorpora o desconto previsto. O preço final é arredondado para cima por unidade.</p></div>
    ${submit('Calcular preço')}</form><section class="panel quote" id="quote">${quoteView()}</section></div>`
    : '<section class="panel"><p>Cadastre pelo menos uma impressora, um filamento e um canal para calcular.</p></section>');
}

function quoteView() {
  if (!quote) return `<h2>Resultado da simulação</h2><p class="empty">Preencha o lote e calcule para ver os custos e o preço sugerido.</p>`;
  const { result: r, estimated, taxPending } = quote;
  return `<h2>Resultado da simulação</h2><p>${esc(quote.name)} · ${quote.units} un.</p>
    ${estimated ? tag('Usa estimativas') : ''} ${taxPending ? tag('Taxas não confirmadas') : ''}
    <div class="quote-price"><span>Preço final por unidade</span><strong>${money(r.unitSale)}</strong></div>
    <dl>${[
      ['Preço de tabela (un. / lote)', `${money(r.unitList)} / ${money(r.list)}`],
      ['Receita do lote', money(r.revenue)], ['Material com purga', money(r.material)], ['Energia', money(r.electricity)],
      ['Depreciação', money(r.depreciation)], ['Reserva', money(r.reserve)], ['Custo do lote', money(r.cost)],
      ['Custo por unidade', money(r.unitCost)], ['Taxas do canal', money(r.fees)], ['Lucro do lote', money(r.profit)],
      ['Margem', `${decimal(r.margin)}%`], ['Markup efetivo', `${decimal(r.markup)}%`]
    ].map(([k,v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${button('Salvar no catálogo', 'save-product', 'Package', 'primary')}`;
}

function products() {
  return title('Catálogo', 'Consulte os preços calculados e as condições salvas para cada lote.', button('Nova precificação','new-price','Plus','primary')) +
    `<section class="panel">${table(['Produto','Canal','Un. por lote','Custo do lote','Preço final / un.','Margem','Ações'],
      data.products.map(x => [`${esc(x.name)} ${x.estimated ? tag('Estimativa') : ''} ${x.taxPending ? tag('Taxas não confirmadas') : ''}`,esc(x.channel),x.units,
        money(x.cost),money(x.price),x.price ? `${decimal((1 - (x.cost + x.fees)/(x.price*x.units))*100)}%` : '—',
        `<div class="row">${recordButton('products', x.id, 'Registrar venda','product-sale')}
          ${recordButton('products', x.id, 'Excluir','delete')}</div>`]), 'Nenhum produto salvo. Use a calculadora para adicionar ao catálogo.')}</section>`;
}

function settings() {
  return title('Configurações', 'Gerencie os padrões de precificação e os arquivos da sua base.') +
    `<div class="dashboard-grid"><section class="panel"><h2>Padrões de precificação</h2><form data-form="settings">
    ${numeric('Energia (R$/kWh)', 'energy', data.settings.energy)}
    ${numeric('Margem padrão (%)', 'target', data.settings.target, 0, 99.99, '0.01')}
    ${select('Perfil', 'profile', ['Pessoa física','Pessoa jurídica'].map(x => option(x, x, data.settings.profile)).join(''))}
    <p>O perfil é cadastral. Inclua encargos aplicáveis no canal ou no custo do lote após confirmá-los.</p>
    ${submit('Salvar configurações')}</form></section>
    <section class="panel"><h2>Exportação e backup</h2><p>Exporte as vendas e o catálogo em CSV ou salve um backup completo em JSON.</p>
    <div class="row">${button('Vendas CSV', 'export-sales', 'Download')}${button('Catálogo CSV', 'export-products', 'Download')}
      ${button('Baixar backup', 'backup', 'Download')}</div>
    <form data-form="restore" class="section"><label>Restaurar backup<input type="file" name="backup" accept=".json,application/json" required></label>
    <p>A restauração substitui os cadastros, as configurações e as vendas atuais.</p>${submit('Restaurar dados')}</form></section></div>`;
}

function fillSale(product) {
  if (!product) return;
  const form = root.querySelector('[data-form="sale"]');
  form.elements.product.value = product.id;
  form.elements.name.value = product.name;
  form.elements.units.value = product.units;
  form.elements.revenue.value = (product.price * product.units).toFixed(2);
  form.elements.cost.value = product.cost.toFixed(2);
  form.elements.fees.value = product.fees.toFixed(2);
}

function download(name, content, type) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function navigate(next) {
  page = next;
  editing = null;
  quote = null;
  menu = false;
  status = '';
  render();
  const heading = root.querySelector('main h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus();
}

function compute(form) {
  const f = new FormData(form);
  const printer = data.printers.find(x => x.id === f.get('printer'));
  const channel = data.channels.find(x => x.id === f.get('channel'));
  const name = f.get('name').trim();
  if (!name) throw new Error('Informe o nome do produto.');
  const units = Number(f.get('units'));
  const materials = [...form.querySelectorAll('.material-row')].map(row => ({
    grams: Number(row.querySelector('[name="grams"]').value),
    purge: Number(row.querySelector('[name="purge"]').value),
    price: data.filaments.find(x => x.id === row.querySelector('[name="filament"]').value).price
  }));
  const result = calculate({
    units, materials, printer, energy: data.settings.energy, fee: channel.fee, fixed: channel.fixed,
    mode: f.get('mode'), ...Object.fromEntries(['hours', 'labor', 'packaging', 'extras', 'waste', 'target', 'discount'].map(k => [k, Number(f.get(k))]))
  });
  quote = { name, units, result, channel: channel.name, estimated: printer.estimated, taxPending: !channel.confirmed };
  root.querySelector('#quote').innerHTML = quoteView();
  createIcons({ icons });
}

function renderQuote() {
  quote = null;
  root.querySelector('#quote').innerHTML = quoteView();
}

root.addEventListener('input', event => {
  if (quote && event.target.closest('[data-form="pricing"]')) renderQuote();
});

root.addEventListener('change', event => {
  if (event.target.matches('[data-form="sale"] [name="product"]')) {
    fillSale(data.products.find(x => x.id === event.target.value));
  }
});

async function run(operation) {
  if (busy || loading) return;
  busy = true;
  const current = generation;
  root.setAttribute('aria-busy', 'true');
  setStatus('');
  try {
    await operation();
  } catch (error) {
    if (generation === current) {
      if (refresh) render();
      setStatus(error.message || 'Não foi possível concluir a operação.', true);
    }
  } finally {
    busy = false;
    root.removeAttribute('aria-busy');
  }
}

root.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const f = new FormData(form);
  const n = k => Number(f.get(k));
  const s = k => f.get(k).trim();
  run(async () => {
    switch (form.dataset.form) {
      case 'login': {
        const { error } = await supabase.auth.signInWithPassword({ email: s('email'), password: f.get('password') });
        if (error) throw new Error('Falha no login. Confira o e-mail e a senha e tente novamente.');
        return;
      }
      case 'pricing':
        compute(form);
        return;
      case 'settings':
        await save({ ...data, settings: { energy: n('energy'), target: n('target'), profile: s('profile') } });
        break;
      case 'registry': {
        const item = { id: editing === 'new' ? uid() : editing, name: s('name') };
        if (!item.name) throw new Error('Informe o nome do cadastro.');
        if (page === 'printers') Object.assign(item, { price: n('price'), watts: n('watts'), life: n('life'), estimated: f.has('estimated') });
        if (page === 'filaments') Object.assign(item, { price: n('price'), color: s('color') });
        if (page === 'channels') Object.assign(item, { fee: n('fee'), fixed: n('fixed'), confirmed: f.has('confirmed') });
        const list = editing === 'new' ? [...data[page], item] : data[page].map(x => x.id === item.id ? item : x);
        await save({ ...data, [page]: list });
        break;
      }
      case 'sale': {
        const item = { id: uid(), name: s('name'), date: s('date'), units: n('units'),
          revenue: n('revenue'), cost: n('cost'), fees: n('fees') };
        if (!item.name) throw new Error('Informe o nome do produto.');
        await save({ ...data, sales: [...data.sales, item] });
        break;
      }
      case 'restore': {
        const file = f.get('backup');
        if (file.size > 4_000_000) throw new Error('O backup excede o limite de 4 MB.');
        let backup;
        try { backup = parseData(JSON.parse(await file.text())); }
        catch { throw new Error('O arquivo não contém um backup válido da Buzzy Cost V2.0.'); }
        if (!window.confirm('Substituir todos os dados atuais pelo backup selecionado?')) return;
        await save(backup);
        break;
      }
      default: return;
    }
    editing = null;
    render();
    setStatus(demo ? 'Salvo na sessão temporária.' : 'Dados salvos.');
  });
});

root.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target || (!target.dataset.action && !target.dataset.page)) return;
  run(async () => {
    if (target.dataset.page) return navigate(target.dataset.page);
    const { action, collection, id } = target.dataset;
    switch (action) {
      case 'demo':
        demo = true;
        render();
        return;
      case 'reload':
        await loadAccount(session);
        return;
      case 'logout':
        if (demo) await loadAccount(null);
        else {
          const { error } = await supabase.auth.signOut({ scope: 'local' });
          if (error) throw new Error('Não foi possível encerrar a sessão.');
        }
        return;
      case 'menu':
        menu = !menu;
        root.querySelector('.sidebar').classList.toggle('open', menu);
        target.setAttribute('aria-expanded', String(menu));
        return;
      case 'settings': return navigate('settings');
      case 'new-price': return navigate('pricing');
      case 'sale-toggle': editing = editing === 'sale' ? null : 'sale'; break;
      case 'new-record': editing = 'new'; break;
      case 'edit': editing = id; break;
      case 'cancel': editing = null; break;
      case 'delete':
        if (!window.confirm('Excluir este registro?')) return;
        await save({ ...data, [collection]: data[collection].filter(x => x.id !== id) });
        editing = null;
        render();
        setStatus('Registro excluído.');
        return;
      case 'add-color': {
        const list = root.querySelector('#materials');
        if (list.children.length >= 32) throw new Error('Limite de 32 linhas de filamento por lote.');
        list.insertAdjacentHTML('beforeend', materialRow(true));
        list.lastElementChild.querySelector('select').focus();
        renderQuote();
        createIcons({ icons });
        return;
      }
      case 'remove-color':
        target.closest('.material-row').remove();
        root.querySelector('[data-action="add-color"]').focus();
        renderQuote();
        return;
      case 'save-product': {
        const { name, units, result, channel, estimated, taxPending } = quote;
        const item = { id: uid(), name, units, channel, estimated,
          cost: result.cost, price: result.unitSale, fees: result.fees, taxPending, date: today() };
        await save({ ...data, products: [...data.products, item] });
        navigate('products');
        setStatus('Produto salvo no catálogo.');
        return;
      }
      case 'product-sale':
        navigate('dashboard');
        editing = 'sale';
        render();
        fillSale(data.products.find(x => x.id === id));
        root.querySelector('[data-form="sale"] input').focus();
        return;
      case 'backup':
        download(`buzzy-backup-${today()}.json`, JSON.stringify(data, null, 2), 'application/json');
        return;
      case 'export-sales':
        download('buzzy-vendas.csv', csv([['Data','Produto','Unidades','Receita (BRL)','Custo (BRL)','Taxas (BRL)','Lucro (BRL)'],
          ...data.sales.map(x => [x.date,x.name,x.units,csvMoney(x.revenue),csvMoney(x.cost),csvMoney(x.fees),csvMoney(x.revenue-x.cost-x.fees)])]), 'text/csv;charset=utf-8');
        return;
      case 'export-products':
        download('buzzy-catalogo.csv', csv([['Produto','Canal','Unidades por lote','Custo do lote (BRL)','Preço final por unidade (BRL)','Taxas (BRL)','Estimativa','Taxas não confirmadas'],
          ...data.products.map(x => [x.name,x.channel,x.units,csvMoney(x.cost),csvMoney(x.price),csvMoney(x.fees),x.estimated ? 'Sim' : 'Não',x.taxPending ? 'Sim' : 'Não'])]), 'text/csv;charset=utf-8');
        return;
      default: return;
    }
    render();
    root.querySelector('.inline-form input')?.focus();
  });
});

render();
supabase?.auth.onAuthStateChange((event, next) => {
  if (event === 'INITIAL_SESSION' || next?.user.id !== session?.user.id) {
    // Supabase calls this listener while holding the auth lock.
    setTimeout(() => void loadAccount(next), 0);
  } else {
    session = next;
  }
});
