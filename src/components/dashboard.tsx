'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Box, Percent, Plus, Receipt, Wallet } from 'lucide-react';
import type { Data, Product, Sale } from '../data';
import { monthlySales, salesPeriod, summarizeSales, type SalesPeriod, type SalesPreset } from '../finance';
import { csvMoney, decimal, displayDate, money, number, text, today } from '../format';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';
import { PageTitle, Table } from './ui/display';

import SalesChart from './sales-chart';

type Props = { data: Data; busy: boolean; save: Save; newPrice: () => void };

type PeriodChoice = SalesPreset | 'custom';

const periodOptions: { id: PeriodChoice; name: string }[] = [
  { id: 'all', name: 'Todas as vendas' },
  { id: 'current-month', name: 'Este mês' },
  { id: 'previous-month', name: 'Mês passado' },
  { id: 'custom', name: 'Escolher datas' }
];

export function Dashboard({ data, busy, save, newPrice }: Props) {
  const [periodChoice, setPeriodChoice] = useState<PeriodChoice>('all');
  const [period, setPeriod] = useState<SalesPeriod>({ from: '', until: '' });
  const [periodError, setPeriodError] = useState('');
  const [showSale, setShowSale] = useState(false);
  const { from, until } = period;
  const sales = useMemo(() => data.sales
    .filter(sale => (!from || sale.date >= from) && (!until || sale.date <= until))
    .sort((a, b) => b.date.localeCompare(a.date)), [data.sales, from, until]);
  const totals = useMemo(() => summarizeSales(sales), [sales]);
  const series = useMemo(() => monthlySales(sales), [sales]);
  const cards = [
    { Icon: ArrowUpRight, label: 'Lucro das vendas', value: totals.profit, note: `${decimal(totals.margin)}% de margem` },
    { Icon: Wallet, label: 'Receita registrada', value: totals.revenue, note: 'Vendas no período' },
    { Icon: Box, label: 'Custos de produção', value: totals.cost, note: 'Custos dos lotes vendidos' },
    { Icon: Percent, label: 'Taxas de venda', value: totals.fees, note: 'Taxas dos canais' }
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
        <Button variant="primary" onClick={newPrice}><Plus /> Nova cotação</Button>
        <Button onClick={() => setShowSale(!showSale)} aria-expanded={showSale}><Receipt /> {showSale ? 'Fechar venda' : 'Registrar venda'}</Button>
      </div>
    </PageTitle>
    {showSale && <SaleForm data={data} busy={busy} onSave={addSale} />}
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
    <div className="dashboard-grid dashboard-overview">
      <section className="panel"><h2>Evolução financeira</h2>
        {sales.length ? <SalesChart series={series} /> : <p className="empty">Nenhuma venda no período selecionado.</p>}
      </section>
      <section className="panel"><h2>Parâmetros de produção</h2><dl>
        <div><dt>Energia</dt><dd>{money(data.settings.energy)} / kWh</dd></div>
        <div><dt>Margem padrão</dt><dd>{decimal(data.settings.target)}%</dd></div>
        <div><dt>Perfil</dt><dd>{data.settings.profile}</dd></div>
        <div><dt>Itens no catálogo</dt><dd>{data.products.length}</dd></div>
      </dl></section>
    </div>
    <section className="panel"><h2>Vendas registradas</h2>
    <Table columns={['Data', 'Produto', 'Un.', 'Receita', 'Lucro', 'Ações']} empty="Nenhuma venda registrada no período."
      items={sales} filter={from + '/' + until}
      cells={sale => [displayDate(sale.date), sale.name, sale.units, money(sale.revenue), money(sale.revenue - sale.cost - sale.fees),
          <Button size="small" aria-label={`Excluir venda de ${sale.name}`} disabled={busy} onClick={() => {
            if (window.confirm('Excluir esta venda?')) void save({ ...data, sales: data.sales.filter(x => x.id !== sale.id) }, 'Venda excluída.');
          }}>Excluir</Button>]} />
    </section>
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
    revenue: number(form, 'revenue'), cost: number(form, 'cost'), fees: number(form, 'fees')
  }))}>
    <h2 id="sale-heading">Registrar venda</h2>
    <Select label="Preencher pelo catálogo" name="product" value={selected} onChange={event => setSelected(event.target.value)}
      options={[{ id: '', name: 'Preenchimento manual' }, ...data.products]} />
    <SaleFields key={selected} product={product} />
    <Submit busy={busy}>Salvar venda</Submit>
  </form>;
}

function SaleFields({ product }: { product?: Product }) {
  const [units, setUnits] = useState(String(product?.units ?? 1));
  const [revenue, setRevenue] = useState<string>();
  const [cost, setCost] = useState<string>();
  const [fees, setFees] = useState<string>();
  const quantity = Number(units);
  const changedQuantity = product !== undefined && quantity !== product.units;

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
  </>;
}
