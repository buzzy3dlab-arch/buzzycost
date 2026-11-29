'use client';

import { useMemo, useState } from 'react';
import { ArrowUpRight, Box, Percent, Plus, Wallet } from 'lucide-react';
import type { Data, Product, Sale } from '../data';
import { monthlySales, summarizeSales } from '../finance';
import { csvMoney, decimal, displayDate, money, number, text, today } from '../format';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';
import { PageTitle, Table } from './ui/display';

import SalesChart from './sales-chart';

type Props = { data: Data; busy: boolean; save: Save; initialProduct: Product | null; newPrice: () => void };

export function Dashboard({ data, busy, save, initialProduct, newPrice }: Props) {
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [showSale, setShowSale] = useState(Boolean(initialProduct));
  const invalidDates = Boolean(from && until && from > until);
  const sales = useMemo(() => data.sales
    .filter(sale => !invalidDates && (!from || sale.date >= from) && (!until || sale.date <= until))
    .sort((a, b) => b.date.localeCompare(a.date)), [data.sales, from, invalidDates, until]);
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

  return <>
    <PageTitle title="Visão geral" description="Acompanhe os resultados das suas vendas e da produção.">
      <Button variant="primary" onClick={newPrice}><Plus /> Nova precificação</Button>
    </PageTitle>
    <div className="row period-filter">
      <Field label="De" type="date" value={from} onChange={event => setFrom(event.target.value)} />
      <Field label="Até" type="date" value={until} onChange={event => setUntil(event.target.value)} />
      <Button disabled={!from && !until} onClick={() => { setFrom(''); setUntil(''); }}>Limpar período</Button>
    </div>
    {invalidDates && <p role="alert" className="status error">A data inicial deve ser anterior ou igual à final.</p>}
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
    <section className="panel"><div className="panel-head"><h2>Vendas registradas</h2>
      <Button onClick={() => setShowSale(!showSale)} aria-expanded={showSale}><Plus /> {showSale ? 'Fechar formulário' : 'Registrar venda'}</Button>
    </div>
    {showSale && <SaleForm data={data} initialProduct={initialProduct} busy={busy} onSave={addSale} />}
    <Table columns={['Data', 'Produto', 'Un.', 'Receita', 'Lucro', 'Ações']} empty="Nenhuma venda registrada no período."
      items={sales} filter={from + '/' + until}
      cells={sale => [displayDate(sale.date), sale.name, sale.units, money(sale.revenue), money(sale.revenue - sale.cost - sale.fees),
          <Button size="small" aria-label={`Excluir venda de ${sale.name}`} disabled={busy} onClick={() => {
            if (window.confirm('Excluir esta venda?')) void save({ ...data, sales: data.sales.filter(x => x.id !== sale.id) }, 'Venda excluída.');
          }}>Excluir</Button>]} />
    </section>
  </>;
}

function SaleForm({ data, initialProduct, busy, onSave }: {
  data: Data; initialProduct: Product | null; busy: boolean; onSave: (sale: Sale) => Promise<void>;
}) {
  const [selected, setSelected] = useState(initialProduct?.id ?? '');
  const product = data.products.find(x => x.id === selected);
  return <form className="inline-form" onSubmit={submitData(form => onSave({
    id: crypto.randomUUID(), name: text(form, 'name'), date: text(form, 'date'), units: number(form, 'units'),
    revenue: number(form, 'revenue'), cost: number(form, 'cost'), fees: number(form, 'fees')
  }))}>
    <Select label="Preencher pelo catálogo" name="product" value={selected} onChange={event => setSelected(event.target.value)}
      options={[{ id: '', name: 'Preenchimento manual' }, ...data.products]} />
    <div className="fields" key={selected}>
      <Field label="Produto" name="name" required maxLength={160} defaultValue={product?.name} />
      <Field label="Data" name="date" type="date" defaultValue={today()} required />
      <Numeric label="Unidades vendidas" name="units" value={product?.units ?? 1} min={1} max={1e6} step={1} />
      <Numeric label="Receita total (R$)" name="revenue" step={0.01} value={csvMoney((product?.price ?? 0) * (product?.units ?? 1))} />
      <Numeric label="Custo total (R$)" name="cost" step={0.01} value={csvMoney(product?.cost ?? 0)} />
      <Numeric label="Taxas totais (R$)" name="fees" step={0.01} value={csvMoney(product?.fees ?? 0)} />
    </div>
    <Submit busy={busy}>Salvar venda</Submit>
  </form>;
}
