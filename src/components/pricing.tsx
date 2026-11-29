'use client';

import { useRef, useState } from 'react';
import { Pencil, Package, Plus, X } from 'lucide-react';
import type { Data } from '../data';
import { decimal, money, number, text, today } from '../format';
import { calculate, type PricingResult } from '../pricing';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

type Quote = { name: string; units: number; channel: string; taxPending: boolean; estimated: boolean; result: PricingResult };

export function Pricing({ data, busy, save, showCatalog }: {
  data: Data; busy: boolean; save: Save; showCatalog: () => void;
}) {
  const [rows, setRows] = useState(['initial']);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState('');
  const resultPanel = useRef<HTMLElement>(null);
  const formPanel = useRef<HTMLFormElement>(null);

  function resetResult() {
    setQuote(null);
    setError('');
  }

  function compute(form: FormData) {
    resetResult();
    try {
      const name = text(form, 'name');
      const printer = data.printers.find(x => x.id === text(form, 'printer'));
      const channel = data.channels.find(x => x.id === text(form, 'channel'));
      if (!name || !printer || !channel) throw new Error('Preencha o nome, a impressora e o canal.');
      const units = number(form, 'units');
      const materials = rows.map(row => {
        const filament = data.filaments.find(x => x.id === text(form, `filament-${row}`));
        if (!filament) throw new Error('Selecione um filamento em cada linha.');
        return { price: filament.price, grams: number(form, `grams-${row}`), purge: number(form, `purge-${row}`) };
      });
      const result = calculate({
        units, materials, printer, energy: data.settings.energy, fee: channel.fee, fixed: channel.fixed,
        mode: text(form, 'mode') === 'markup' ? 'markup' : 'margin',
        hours: number(form, 'hours'), labor: number(form, 'labor'), packaging: number(form, 'packaging'),
        extras: number(form, 'extras'), waste: number(form, 'waste'), target: number(form, 'target'),
        discount: number(form, 'discount')
      });
      setQuote({ name, units, channel: channel.name, estimated: printer.estimated, taxPending: !channel.confirmed, result });
      requestAnimationFrame(() => {
        resultPanel.current?.scrollIntoView({ block: 'start' });
        resultPanel.current?.focus({ preventScroll: true });
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Confira os dados do lote.');
    }
  }

  async function saveProduct() {
    if (!quote) return;
    const { result, ...fields } = quote;
    const product = { ...fields, id: crypto.randomUUID(), date: today(), cost: result.cost,
      price: result.unitSale, fees: result.fees };
    if (await save({ ...data, products: [...data.products, product] }, 'Produto salvo no catálogo.')) showCatalog();
  }

  return <>
    <PageTitle title="Calculadora" description="Calcule custos e preços por lote ou por unidade, com consumo por cor." />
    {!data.printers.length || !data.filaments.length || !data.channels.length
      ? <section className="panel"><p>Cadastre pelo menos uma impressora, um filamento e um canal para calcular.</p></section>
      : <div className="pricing-grid"><form className="panel" ref={formPanel} tabIndex={-1} onSubmit={submitData(compute)} onChange={resetResult}>
        <h2>Dados do lote</h2><div className="fields">
          <Field label="Nome do produto" name="name" required maxLength={160} />
          <Numeric label="Unidades por lote" name="units" value={1} min={1} max={1e6} step={1} />
          <Select label="Impressora" name="printer" options={data.printers.map(p => ({
            id: p.id, name: p.name + (p.estimated ? ' (estimativa)' : '')
          }))} />
          <Numeric label="Tempo total de impressão (h)" name="hours" value={1} />
        </div>
        <div className="section"><div className="panel-head"><h2>Consumo por cor</h2>
          <Button disabled={rows.length >= 32} onClick={() => {
            resetResult();
            setRows([...rows, crypto.randomUUID()]);
          }}><Plus /> Adicionar cor</Button>
        </div><p>Informe os pesos totais do lote. Conte a purga uma vez por cor.</p>
        {rows.map((row, i) => <div className="material-row" key={row}>
          <Select label={`Filamento ${i + 1}`} name={`filament-${row}`} options={data.filaments} />
          <Numeric label="Peças e suportes (g)" name={`grams-${row}`} />
          <Numeric label="Purga (g)" name={`purge-${row}`} />
          {rows.length > 1 && <Button size="small" aria-label={`Remover cor ${i + 1}`} onClick={() => {
            setRows(rows.filter(key => key !== row));
            resetResult();
          }}><X /> Remover cor</Button>}
        </div>)}
        </div>
        <div className="section"><h2>Custos adicionais</h2><div className="fields">
          <Numeric label="Mão de obra do lote (R$)" name="labor" />
          <Numeric label="Embalagem por unidade (R$)" name="packaging" />
          <Numeric label="Outros custos do lote (R$)" name="extras" />
          <Numeric label="Reserva sobre custo de impressão (%)" name="waste" max={100} />
        </div></div>
        <div className="section"><h2>Estratégia de preço</h2><div className="fields">
          <Select label="Canal" name="channel" options={data.channels.map(c => ({
            id: c.id, name: c.name + (c.confirmed ? '' : ' (taxas não confirmadas)')
          }))} />
          <Select label="Método" name="mode" options={[{ id: 'margin', name: 'Margem sobre a receita' }, { id: 'markup', name: 'Markup sobre o custo' }]} />
          <Numeric label="Meta (%)" name="target" value={data.settings.target} max={10000} step={0.01} />
          <Numeric label="Desconto previsto (%)" name="discount" max={99.99} step={0.01} />
        </div><p>O preço de tabela incorpora o desconto previsto. O preço final é arredondado para cima por unidade.</p></div>
        {error && <p className="status error" role="alert">{error}</p>}
        <Submit>Calcular preço</Submit>
      </form>
      <section className="panel quote" ref={resultPanel} tabIndex={-1} aria-label="Resultado da simulação"><h2>Resultado da simulação</h2>
        {quote ? <>
          <p>{quote.name} · {quote.units} un.</p>
          <div className="row">{quote.estimated && <Tag>Usa estimativas</Tag>}{quote.taxPending && <Tag>Taxas não confirmadas</Tag>}</div>
          <div className="quote-price"><span>Preço final por unidade</span><strong>{money(quote.result.unitSale)}</strong></div>
          <QuoteDetails result={quote.result} />
          <div className="row">
            <Button variant="primary" disabled={busy} onClick={() => void saveProduct()}><Package /> Salvar no catálogo</Button>
            <Button onClick={() => {
              formPanel.current?.scrollIntoView({ block: 'start' });
              formPanel.current?.focus({ preventScroll: true });
            }}><Pencil /> Editar lote</Button>
          </div>
        </> : <p className="empty">Preencha o lote e calcule para ver os custos e o preço sugerido.</p>}
      </section></div>}
  </>;
}

function QuoteDetails({ result: r }: { result: PricingResult }) {
  return <dl>{[
    ['Preço de tabela (un. / lote)', `${money(r.unitList)} / ${money(r.list)}`],
    ['Receita do lote', money(r.revenue)], ['Material com purga', money(r.material)], ['Energia', money(r.electricity)],
    ['Depreciação', money(r.depreciation)], ['Reserva', money(r.reserve)], ['Custo do lote', money(r.cost)],
    ['Custo por unidade', money(r.unitCost)], ['Taxas do canal', money(r.fees)], ['Lucro do lote', money(r.profit)],
    ['Margem', `${decimal(r.margin)}%`], ['Markup efetivo', `${decimal(r.markup)}%`]
  ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
