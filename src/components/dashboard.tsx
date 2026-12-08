'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowUpRight, Box, CheckCircle2, ChevronRight, Percent, Receipt, Wallet } from 'lucide-react';
import type { AttentionItem } from '../attention';
import type { Links } from './links';
import type { Data, Product, Sale, Supply } from '../data';
import { planFilamentGrams, readyStock, saleSupplyNeeds } from '../supplies';
import { NeedsPreview, useMainRoll } from './ready-stock';
import { hourlyRanking, monthlySales, openOrders, salesPeriod, summarizeSales, topSellers, type SalesPeriod, type SalesPreset } from '../finance';
import { csvMoney, decimal, displayDate, money, number, text, today } from '../format';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { MonthClose } from './month-close';
import { costPending, monthBounds } from '../month-close';
import { CatalogDialog } from './catalog-dialog';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';
import { PageTitle, Table, Tag } from './ui/display';

import SalesChart from './sales-chart';

type Props = {
  data: Data; busy: boolean; save: Save;
  attention: AttentionItem[]; onAttention: (item: AttentionItem) => void; markAttentionSeen?: () => void; links: Links;
};

type PeriodChoice = SalesPreset | 'custom';

const periodOptions: { id: PeriodChoice; name: string }[] = [
  { id: 'all', name: 'Todas as vendas' },
  { id: 'current-month', name: 'Este mês' },
  { id: 'previous-month', name: 'Mês passado' },
  { id: 'custom', name: 'Escolher datas' }
];

export function Dashboard({ data, busy, save, attention, onAttention, markAttentionSeen, links }: Props) {
  const [periodChoice, setPeriodChoice] = useState<PeriodChoice>('all');
  const [period, setPeriod] = useState<SalesPeriod>({ from: '', until: '' });
  const [periodError, setPeriodError] = useState('');
  const [showSale, setShowSale] = useState(false);
  const [onlyPending, setOnlyPending] = useState(false);
  const [fixing, setFixing] = useState<Sale | null>(null);
  const salesPanel = useRef<HTMLElement>(null);
  const { from, until } = period;
  const sales = useMemo(() => data.sales
    .filter(sale => (!from || sale.date >= from) && (!until || sale.date <= until))
    .sort((a, b) => b.date.localeCompare(a.date)), [data.sales, from, until]);
  const totals = useMemo(() => summarizeSales(sales), [sales]);
  const series = useMemo(() => monthlySales(sales), [sales]);
  const best = useMemo(() => topSellers(sales), [sales]);
  const hourly = useMemo(() => hourlyRanking(data.products), [data.products]);
  const pipeline = openOrders(data.orders);
  const estimatedSales = sales.filter(sale => sale.estimated).length;
  const pendingSales = sales.filter(costPending);
  const listed = onlyPending ? pendingSales : sales;

  function reviewMonth(month: string) {
    setPeriodChoice('custom');
    setPeriodError('');
    const { start, end } = monthBounds(month);
    setPeriod({ from: start, until: end });
    setOnlyPending(true);
    requestAnimationFrame(() => salesPanel.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }
  const cards = [
    { Icon: ArrowUpRight, label: 'Lucro das vendas', value: totals.profit, note: `${decimal(totals.margin)}% de margem` },
    { Icon: Wallet, label: 'Receita registrada', value: totals.revenue, note: 'Vendas no período' },
    { Icon: Box, label: 'Custos de produção', value: totals.cost, note: 'Custos dos lotes vendidos' },
    { Icon: Percent, label: 'Taxas e impostos', value: totals.fees, note: 'Taxas dos canais e impostos' }
  ];

  async function addSale(sale: Sale) {
    if (await save({ ...data, sales: [...data.sales, sale] }, 'Venda registrada.')) setShowSale(false);
  }

  function choosePeriod(choice: PeriodChoice) {
    setPeriodChoice(choice);
    setPeriodError('');
    if (choice !== 'custom') setPeriod(salesPeriod(choice, today()));
  }

  function applyPeriod(values: FormData) {
    const from = text(values, 'from');
    const until = text(values, 'until');
    if (!from || !until || from > until) {
      setPeriodError('Escolha uma data final igual ou posterior à data inicial.');
      return;
    }
    setPeriodError('');
    setPeriod({ from, until });
  }

  return <>
    <PageTitle title="Vendas" description="Veja quanto entrou, quanto saiu e quanto sobrou nas vendas registradas.">
      <div className="row dashboard-actions">
        <Button variant={showSale ? undefined : 'primary'} onClick={() => setShowSale(!showSale)} aria-expanded={showSale}>
          <Receipt /> {showSale ? 'Fechar' : 'Registrar venda'}</Button>
      </div>
    </PageTitle>
    {showSale && <SaleForm data={data} busy={busy} onSave={addSale} />}
    <AttentionPanel items={attention} onOpen={onAttention} onMarkSeen={markAttentionSeen} />
    <MonthClose data={data} busy={busy} save={save} onReview={reviewMonth} />
    <div className="dashboard-period">
      <Select label="Período das vendas" value={periodChoice} onChange={event => choosePeriod(event.target.value as PeriodChoice)}
        options={periodOptions} />
      <p className="dashboard-period-note" aria-live="polite">
        {sales.length === 1 ? '1 venda' : `${sales.length} vendas`}
        {from ? ` · ${displayDate(from)} a ${displayDate(until)}` : ''}
      </p>
      {periodChoice === 'custom' && <form className="dashboard-period-form" onSubmit={submitData(applyPeriod)}
        onChange={() => setPeriodError('')}>
        <div className="fields">
          <Field label="Data inicial" name="from" type="date" defaultValue={from} required />
          <Field label="Data final" name="until" type="date" defaultValue={until} required />
        </div>
        {periodError && <p className="status error" role="alert">{periodError}</p>}
        <Submit>Aplicar período</Submit>
      </form>}
    </div>
    <div className="metrics">{cards.map(({ Icon, label, value, note }) => <article className="panel metric" key={label}>
      <span className="metric-icon"><Icon aria-hidden="true" /></span><p>{label}</p><strong>{money(value)}</strong><small>{note}</small>
    </article>)}</div>
    <section className="panel" ref={salesPanel}><h2>Vendas registradas</h2>
    {(pendingSales.length > 0 || onlyPending) && <label className="check">
      <input type="checkbox" checked={onlyPending} onChange={event => setOnlyPending(event.target.checked)} />
      Só vendas com custo a conferir ({pendingSales.length})
    </label>}
    <Table cardsOnMobile labeled columns={['Data', 'Produto', 'Un.', 'Receita', 'Lucro', 'Ações']}
      empty={onlyPending ? 'Nenhuma venda com custo a conferir no período.' : 'Nenhuma venda registrada no período.'}
      items={listed} filter={from + '/' + until + String(onlyPending)}
      cells={sale => [displayDate(sale.date), <div className="proposal-identity">{sale.name}
          {(sale.orderId || costPending(sale)) && <div className="row">
            {sale.orderId && <Tag neutral>Encomenda</Tag>}{sale.estimated ? <Tag>Custo estimado</Tag> : costPending(sale) && <Tag>Sem custo</Tag>}</div>}</div>, sale.units, money(sale.revenue), money(sale.revenue - sale.cost - sale.fees),
          <div className="row">
            {sale.orderId && data.orders.some(order => order.id === sale.orderId) &&
              <Button size="small" onClick={() => links.openOrder(sale.orderId!)}>{costPending(sale) ? 'Conferir na encomenda' : 'Ver encomenda'}</Button>}
            {!sale.orderId && costPending(sale) && <Button size="small" disabled={busy} onClick={() => setFixing(sale)}>Informar custo</Button>}
            <Button size="small" aria-label={`Excluir venda de ${sale.name}`} disabled={busy} onClick={() => {
              const deducted = data.supplies.some(supply => supply.consumptions?.some(record => record.saleId === sale.id));
              if (sale.orderId && !window.confirm('Esta venda veio de uma encomenda entregue. Excluir mesmo assim? ' +
                'Ela volta se a encomenda for editada.')) return;
              void save({ ...data, sales: data.sales.filter(x => x.id !== sale.id) },
                deducted ? 'Venda excluída. Os insumos voltaram ao estoque.' : 'Venda excluída.', undefined, { undoable: true });
            }}>Excluir</Button>
          </div>]} />
    </section>
    {fixing && <SaleCostDialog sale={fixing} busy={busy} onClose={() => setFixing(null)} onSave={async (cost, fees) => {
      if (await save({ ...data, sales: data.sales.map(item => item.id === fixing.id ? { ...item, cost, fees, estimated: undefined } : item) },
        'Custo da venda atualizado.')) setFixing(null);
    }} />}
    <div className="dashboard-grid dashboard-overview">
      <section className="panel"><h2>Evolução financeira</h2>
        {sales.length ? <SalesChart series={series} /> : <p className="empty">Nenhuma venda no período selecionado.</p>}
      </section>
      <section className="panel"><h2>Encomendas em aberto</h2>
        <p><strong>{money(pipeline.total)}</strong> em {pipeline.count} {pipeline.count === 1 ? 'encomenda' : 'encomendas'}
          {pipeline.deposits > 0 && <> · {money(pipeline.deposits)} já recebido de sinal</>}.</p>
        <p><strong>{money(pipeline.receivable)}</strong> ainda a receber dos clientes
          {pipeline.unpaidDelivered > 0 && <>, incluindo {pipeline.unpaidDelivered === 1 ? '1 encomenda entregue'
            : `${pipeline.unpaidDelivered} encomendas entregues`} sem pagamento completo</>}.</p>
        <p>Ao marcar uma encomenda como Entregue, a venda entra aqui automaticamente.</p>
        {estimatedSales > 0 && <p className="order-profit-notice">{estimatedSales === 1 ? '1 venda usa' : `${estimatedSales} vendas usam`} custo
          estimado pela cotação. Use Conferir lucro na encomenda para registrar o custo real.</p>}
      </section>
    </div>
    <div className="dashboard-insights">
      <section className="panel"><h2>Peças que mais lucraram</h2>
        {best.length ? <ol className="insight-list">{best.map(item => <li key={item.name}>
          <strong>{item.name}</strong><span>{money(item.profit)} · {item.units} un.</span>
        </li>)}</ol> : <p className="empty">Sem vendas no período.</p>}
      </section>
      <section className="panel"><h2>Melhor uso da impressora</h2>
        {hourly.length ? <ol className="insight-list">{hourly.map(item => <li key={item.id}>
          <strong>{item.name}</strong><span>{money(item.perHour)}/h de impressão</span>
        </li>)}</ol> : <p className="empty">Salve cotações com o tempo de impressão para comparar.</p>}
        <p>Lucro por hora de impressão no preço salvo do Catálogo.</p>
      </section>
    </div>
  </>;
}

function SaleForm({ data, busy, onSave }: {
  data: Data; busy: boolean; onSave: (sale: Sale) => Promise<void>;
}) {
  const formPanel = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formPanel.current?.scrollIntoView({ block: 'start' });
    formPanel.current?.focus({ preventScroll: true });
  }, []);
  const [selected, setSelected] = useState('');
  const product = data.products.find(x => x.id === selected);
  return <form className="panel sale-form" ref={formPanel} tabIndex={-1} aria-labelledby="sale-heading" onSubmit={submitData(form => onSave({
    id: crypto.randomUUID(), name: text(form, 'name'), date: text(form, 'date'), units: number(form, 'units'),
    revenue: number(form, 'revenue'), cost: number(form, 'cost'), fees: number(form, 'fees'),
    ...(product ? { productId: product.id } : {}),
    ...(product && usesStock(product) && !form.has('deductSupplies') ? { skipSupplies: true } : {}),
    ...(product && number(form, 'readyUnits') > 0 ? { readyUnits: Math.min(number(form, 'readyUnits'), number(form, 'units')) } : {}),
    ...(form.has('deductSupplies') && text(form, 'filamentId') ? { filamentId: text(form, 'filamentId') } : {})
  }))}>
    <h2 id="sale-heading">Registrar venda</h2>
    <Select label="Preencher pelo catálogo" name="product" value={selected} onChange={event => setSelected(event.target.value)}
      options={[{ id: '', name: 'Preenchimento manual' }, ...data.products]} />
    <SaleFields key={selected} product={product} supplies={data.supplies} ready={product ? readyStock(data, product.id) : 0} />
    <Submit busy={busy}>Salvar venda</Submit>
  </form>;
}

/** A catalog piece takes supplies or filament out of stock when sold. */
const productPlan = (product?: Product) => product?.inputs ? { units: product.units, inputs: product.inputs } : undefined;
const usesStock = (product: Product) => Boolean(product.inputs?.supplies?.length) || planFilamentGrams(productPlan(product), 1) > 0;

function SaleFields({ product, supplies, ready }: { product?: Product; supplies: Supply[]; ready: number }) {
  const [deduct, setDeduct] = useState(true);
  const { roll, select } = useMainRoll(product, supplies);
  const [units, setUnits] = useState(String(product?.units ?? 1));
  const [revenue, setRevenue] = useState<string>();
  const [cost, setCost] = useState<string>();
  const [fees, setFees] = useState<string>();
  const quantity = Number(units);
  const changedQuantity = product !== undefined && quantity !== product.units;
  const [editedReady, setReadyUnits] = useState<string>();
  // Until edited, the sale takes as many ready pieces as it can.
  const readyUnits = editedReady ?? String(Math.max(0, Math.min(ready, quantity || 0)));
  const fromStock = Math.min(Math.max(0, Number(readyUnits) || 0), quantity, Math.max(0, ready));

  return <>
    <div className="fields">
      <Field label="Produto" name="name" required maxLength={160} defaultValue={product?.name} />
      <Field label="Data" name="date" type="date" defaultValue={today()} required />
      <Numeric label="Unidades vendidas" name="units" value={units} min={1} max={1e6} step={1}
        onChange={event => {
          setUnits(event.target.value);
          if (product) setFees(undefined);
        }} />
      <Numeric label="Receita total (R$)" name="revenue" step={0.01}
        value={revenue ?? csvMoney((product?.price ?? 0) * quantity)} onChange={event => setRevenue(event.target.value)} />
      <Numeric label="Custo total (R$)" name="cost" step={0.01}
        value={cost ?? csvMoney(product ? product.cost / product.units * quantity : 0)} onChange={event => setCost(event.target.value)} />
      <Numeric label="Taxas totais (R$)" name="fees" step={0.01}
        value={fees ?? (changedQuantity ? '' : csvMoney(product?.fees ?? 0))} onChange={event => setFees(event.target.value)} />
    </div>
    {changedQuantity && <p aria-live="polite">Informe as taxas do pedido para a nova quantidade. Confira os totais antes de salvar.</p>}
    {product && ready > 0 && <div className="sale-ready">
      <Numeric label={`Peças prontas usadas (${ready} em estoque)`} name="readyUnits" value={readyUnits} min={0}
        max={Math.min(ready, quantity || 1)} step={1} required={false} onChange={event => setReadyUnits(event.target.value)} />
      <small>Usar peças prontas reduz apenas o saldo de pronta-entrega.</small>
    </div>}
    {product && usesStock(product) && quantity - fromStock > 0 ? <div className="sale-supplies">
      <label className="check">
        <input type="checkbox" name="deductSupplies" checked={deduct} onChange={event => setDeduct(event.target.checked)} />
        Dar baixa nos insumos {fromStock > 0 ? `das ${quantity - fromStock} peças impressas agora` : 'desta venda'}
      </label>
      {deduct && select}
      {deduct && quantity > 0 && <NeedsPreview supplies={supplies}
        needs={saleSupplyNeeds({ units: quantity, productId: product.id, filamentId: roll, readyUnits: fromStock }, [product], supplies)} />}
      <p>Desmarque se as peças já estavam prontas e os insumos já foram descontados.</p>
    </div> : null}
  </>;
}

const attentionPreview = 6;

function AttentionPanel({ items, onOpen, onMarkSeen }: {
  items: AttentionItem[]; onOpen: (item: AttentionItem) => void; onMarkSeen?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, attentionPreview);
  if (!items.length) return <section className="panel attention attention-clear" aria-label="Pendências">
    <CheckCircle2 aria-hidden="true" /><p><strong>Tudo em dia.</strong> Nenhuma encomenda atrasada, orçamento esperando retorno ou insumo em falta.</p>
  </section>;
  return <section className="panel attention" aria-labelledby="attention-title">
    <div className="panel-head"><h2 id="attention-title"><AlertTriangle aria-hidden="true" /> Precisa de atenção</h2>
      {onMarkSeen && <Button size="small" onClick={onMarkSeen}>Marcar todos como vistos</Button>}</div>
    <ul>{shown.map(item => <li key={item.id}>
      <button type="button" className="attention-item" data-severity={item.severity} onClick={() => onOpen(item)}>
        <span className="attention-dot" aria-hidden="true" />
        <span className="attention-text"><strong>{item.title}</strong><small>{item.detail}</small></span>
        <span className="attention-action">{item.action}<ChevronRight aria-hidden="true" /></span>
      </button>
    </li>)}</ul>
    {items.length > attentionPreview && <Button size="small" onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Mostrar menos' : `Ver todas (${items.length})`}</Button>}
  </section>;
}

function SaleCostDialog({ sale, busy, onSave, onClose }: {
  sale: Sale; busy: boolean; onSave: (cost: number, fees: number) => Promise<void>; onClose: () => void;
}) {
  const [cost, setCost] = useState(sale.cost ? String(sale.cost) : '');
  const [fees, setFees] = useState(String(sale.fees));
  const profit = sale.revenue - (Number(cost) || 0) - (Number(fees) || 0);
  return <CatalogDialog title={`Custo da venda · ${sale.name}`} onClose={onClose}>
    <form className="order-form" onSubmit={submitData(() => onSave(Math.round(Number(cost) * 100) / 100, Math.round(Number(fees) * 100) / 100))}>
      <p>{displayDate(sale.date)} · {sale.units} un. · {money(sale.revenue)}</p>
      <div className="fields">
        <Numeric label="Custo total (R$)" name="cost" value={cost} step={0.01} onChange={event => setCost(event.target.value)} />
        <Numeric label="Taxas totais (R$)" name="fees" value={fees} step={0.01} onChange={event => setFees(event.target.value)} />
      </div>
      <p className={profit < 0 ? 'order-profit-loss' : 'order-profit-gain'}>Lucro desta venda <strong>{money(profit)}</strong></p>
      <Submit busy={busy}>Salvar custo</Submit>
    </form>
  </CatalogDialog>;
}
