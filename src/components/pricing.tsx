'use client';

import { useRef, useState } from 'react';
import { Copy, ImagePlus, Pencil, Package, Plus, X } from 'lucide-react';
import type { Data, Product, QuoteInputs } from '../data';
import { FILAMENT_PRICE_PER_KG, registerQuote } from '../catalog';
import { decimal, money, number, text, today } from '../format';
import { calculate, printingMinutes, type PricingResult } from '../pricing';
import { defaultNuvemshop, nuvemshopRate, type NuvemshopPayment, type NuvemshopProfile } from '../nuvemshop';
import { feeLabel, NuvemshopFees } from './nuvemshop-fees';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

type Quote = {
  product: Product;
  result: PricingResult;
  status: 'saving' | 'saved' | 'retry';
  rate: { fee: number; fixed: number };
  nuvemshop?: NuvemshopProfile;
};

const defaultDirect = { id: 'direct', name: 'Venda direta', fee: 0, fixed: 0, confirmed: false };

const legacyShopPayments = new Map<string, NuvemshopPayment>([
  ['Nuvemshop · Cartão', 'card'], ['Nuvemshop · Pix', 'pix'], ['Nuvemshop · Boleto', 'boleto'],
  ['Nuvemshop · Outro pagamento', 'external']
]);
const priceForCopy = new Intl.NumberFormat('pt-BR', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
}).format;

export function Pricing({ data, busy, save, showCatalog, openPhoto, repriceProduct }: {
  data: Data; busy: boolean; save: Save; showCatalog: () => void; openPhoto: (product: Product) => void;
  repriceProduct: Product | null;
}) {
  const restored = repriceProduct?.inputs;
  const restoredShop = restored?.shop;
  const oldChannel = repriceProduct?.channel ?? '';
  const legacyPayment = legacyShopPayments.get(oldChannel);
  const direct = data.channels.find(item => item.id === 'direct') ?? defaultDirect;
  const matchingChannel = data.channels.find(item => item.name === oldChannel);
  const currentShop = data.settings.nuvemshop ?? defaultNuvemshop;
  const initialWhere = restored?.channelId ?? (
    !repriceProduct || oldChannel === direct.name || oldChannel === defaultDirect.name ? 'direct'
      : legacyPayment === 'external' && currentShop.plan === 'comeco' ? ''
      : legacyPayment ? 'nuvemshop' : matchingChannel ? `custom:${matchingChannel.id}` : ''
  );
  const [where, setWhere] = useState(initialWhere);
  const [shopProfile, setShopProfile] = useState(restoredShop?.profile ?? currentShop);
  const [shopPayment, setShopPayment] = useState<NuvemshopPayment>(
    restoredShop?.payment ?? (initialWhere === 'nuvemshop' ? legacyPayment : undefined) ?? 'card'
  );
  const [rows, setRows] = useState(() => (restored?.materials ?? [{ grams: '', purge: 0 }])
    .map((material, index) => ({ ...material, id: String(index) })));
  const channels = [{ id: 'direct', name: 'Venda direta' }, { id: 'nuvemshop', name: 'Nuvemshop' },
    ...data.channels.filter(item => item.id !== 'direct').map(item => ({
      id: `custom:${item.id}`, name: item.name === 'Nuvemshop' ? 'Nuvemshop (personalizado)' : item.name
    }))];
  const activeChannel = channels.some(channel => channel.id === where) ? where : '';
  const selectedPrinter = restored?.printerId ?? data.printers[0]?.id;
  const validPrinter = data.printers.some(printer => printer.id === selectedPrinter);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const resultPanel = useRef<HTMLElement>(null);
  const formPanel = useRef<HTMLFormElement>(null);
  const shopProfileEdited = useRef(false);

  function resetResult() {
    setQuote(null);
    setError('');
    setCopyStatus('');
  }

  async function persist(draft: Quote, products: Product[]) {
    const settings = draft.nuvemshop ? { ...data.settings, nuvemshop: draft.nuvemshop } : data.settings;
    const saved = await save({ ...data, settings, products }, 'Cotação salva no catálogo.');
    setQuote(current => current === draft ? { ...draft, status: saved ? 'saved' : 'retry' } : current);
  }

  async function compute(form: FormData) {
    if (busy) return;
    resetResult();
    try {
      const name = text(form, 'name');
      const printer = data.printers.find(x => x.id === text(form, 'printer'));
      const external = shopPayment === 'external';
      const additional = number(form, external ? 'external-percent' : 'installment');
      const fixed = number(form, 'external-fixed');
      const externalConfirmed = form.has('external-confirmed');
      const paymentProfile = external ? { ...shopProfile, confirmed: externalConfirmed } : shopProfile;
      const channel = activeChannel === 'nuvemshop' ? nuvemshopRate(paymentProfile, shopPayment, additional, fixed)
        : activeChannel === 'direct' ? direct : data.channels.find(x => `custom:${x.id}` === activeChannel);
      if (!name || !printer || !channel) throw new Error('Preencha o nome, a impressora e o canal.');
      const units = number(form, 'units');
      const inputs: QuoteInputs = {
        printerId: printer.id, channelId: activeChannel,
        minutes: printingMinutes(text(form, 'hours'), text(form, 'minutes')),
        materials: rows.map(row => ({ grams: number(form, `grams-${row.id}`), purge: number(form, `purge-${row.id}`) })),
        mode: text(form, 'mode') === 'markup' ? 'markup' : 'margin',
        labor: number(form, 'labor'), packaging: number(form, 'packaging'), extras: number(form, 'extras'),
        waste: number(form, 'waste'), target: number(form, 'target'), discount: number(form, 'discount'),
        shop: activeChannel === 'nuvemshop' ? { profile: shopProfile, payment: shopPayment, additional, fixed, externalConfirmed } : undefined
      };
      const result = calculate({
        ...inputs, units, hours: inputs.minutes / 60, printer, energy: data.settings.energy,
        materials: inputs.materials.map(material => ({ ...material, price: FILAMENT_PRICE_PER_KG })),
        fee: channel.fee, fixed: channel.fixed
      });
      const { product, products } = registerQuote(data.products, {
        name, units, channel: channel.name, estimated: printer.estimated, taxPending: !channel.confirmed,
        date: today(), cost: result.cost, price: result.unitSale, fees: result.fees, inputs
      }, crypto.randomUUID());
      const draft: Quote = { product, result, status: 'saving', rate: channel,
        nuvemshop: restoredShop && !shopProfileEdited.current ? undefined : inputs.shop?.profile };
      setQuote(draft);
      requestAnimationFrame(() => {
        resultPanel.current?.scrollIntoView({ block: 'start' });
        resultPanel.current?.focus({ preventScroll: true });
      });
      await persist(draft, products);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Confira os dados do lote.');
    }
  }

  async function retry(draft: Quote) {
    if (busy) return;
    const { product, products } = registerQuote(data.products, draft.product, draft.product.id);
    const pending: Quote = { ...draft, product, status: 'saving' };
    setQuote(pending);
    await persist(pending, products);
  }

  async function copyPrice(value: number) {
    try {
      await navigator.clipboard.writeText(priceForCopy(value));
      setCopyStatus('Preço copiado.');
    } catch {
      setCopyStatus('Use o valor exibido para copiar manualmente.');
    }
  }

  return <>
    <PageTitle title="Calculadora" description={repriceProduct
      ? restored ? 'Confira os dados recuperados e ajuste o que precisar.' : 'Confira o produto e preencha os dados da impressão para recalcular.'
      : 'Informe os dados da impressão e veja quanto cobrar e quanto sobra.'} />
    {!data.printers.length
      ? <section className="panel"><p>Cadastre pelo menos uma impressora para calcular.</p></section>
      : <div className="pricing-grid"><form className="panel" ref={formPanel} tabIndex={-1} onSubmit={submitData(compute)} onChange={resetResult}>
        <div className="fields quote-inputs">
          <Field label="Produto" name="name" required maxLength={160} defaultValue={repriceProduct?.name} />
          <Numeric label="Quantidade de peças" name="units" value={repriceProduct?.units ?? 1} min={1} max={1e6} step={1} />
          <fieldset className="quote-duration">
            <legend>Tempo do lote</legend>
            <div className="fields">
              <Numeric label="Horas" name="hours" value={restored ? Math.floor(restored.minutes / 60) : ''} step={1} required={false} />
              <Numeric label="Minutos" name="minutes" value={restored ? restored.minutes % 60 : ''} min={0} max={59} step={1} required={false} />
            </div>
          </fieldset>
          <Numeric label="Filamento do lote (g)" name="grams-0" value={rows[0].grams} />
          <Select label="Onde vai vender?" value={activeChannel} required
            options={activeChannel ? channels : [{ id: '', name: 'Selecione um canal' }, ...channels]}
            onChange={event => setWhere(event.target.value)} />
          {data.printers.length > 1 || !validPrinter
            ? <Select label="Impressora" name="printer" required defaultValue={validPrinter ? selectedPrinter : ''}
              options={validPrinter ? data.printers : [{ id: '', name: 'Selecione uma impressora' }, ...data.printers]} />
            : <input type="hidden" name="printer" value={selectedPrinter} />}
        </div>
        {activeChannel === 'nuvemshop' && <NuvemshopFees profile={shopProfile} method={shopPayment}
          saved={restoredShop} onMethod={setShopPayment} onProfile={profile => {
            shopProfileEdited.current = true;
            setShopProfile(profile);
          }} />}
        <p>Use o peso total do fatiador, com suportes e purga. Filamento a {money(FILAMENT_PRICE_PER_KG)}/kg.</p>
        <details className="quote-options">
          <summary>Mão de obra, embalagem e outros custos</summary>
          <div className="fields">
            <Numeric label="Mão de obra do lote (R$)" name="labor" value={restored?.labor ?? 0} />
            <Numeric label="Embalagem por unidade (R$)" name="packaging" value={restored?.packaging ?? 0} />
            <Numeric label="Outros custos do lote (R$)" name="extras" value={restored?.extras ?? 0} />
            <Numeric label="Reserva sobre custo de impressão (%)" name="waste" value={restored?.waste ?? 0} max={100} />
          </div>
        </details>
        <details className="quote-options">
          <summary>Margem, desconto e cores</summary>
          <div className="fields">
            <Select label="Método" name="mode" defaultValue={restored?.mode ?? "margin"} options={[{ id: 'margin', name: 'Margem sobre a venda' }, { id: 'markup', name: 'Markup sobre o custo' }]} />
            <Numeric label="Meta (%)" name="target" value={restored?.target ?? data.settings.target} max={10000} step={0.01} />
            <Numeric label="Desconto previsto (%)" name="discount" value={restored?.discount ?? 0} max={99.99} step={0.01} />
          </div>
          <div className="panel-head"><h2>Filamento adicional</h2>
            <Button disabled={rows.length >= 32} onClick={() => {
              resetResult();
              setRows([...rows, { id: crypto.randomUUID(), grams: 0, purge: 0 }]);
            }}><Plus /> Adicionar cor</Button>
          </div>
          <p>Acrescente apenas o peso que ainda falta contabilizar no total do lote.</p>
          <Numeric label="Purga extra (g)" name="purge-0" value={rows[0].purge} />
          {rows.slice(1).map((row, i) => <fieldset className="material-color" key={row.id}>
            <legend>Cor extra {i + 1}</legend>
            <div className="fields">
              <Numeric label="Peças e suportes (g)" name={`grams-${row.id}`} value={row.grams} />
              <Numeric label="Purga (g)" name={`purge-${row.id}`} value={row.purge} />
            </div>
            <div className="row"><Button size="small" aria-label={`Remover cor extra ${i + 1}`} onClick={() => {
              setRows(rows.filter(item => item.id !== row.id));
              resetResult();
            }}><X /> Remover cor</Button></div>
          </fieldset>)}
        </details>
        {error && <p className="status error" role="alert">{error}</p>}
        <Submit busy={busy}>Ver preço e salvar</Submit>
      </form>
      <section className="panel quote" ref={resultPanel} tabIndex={-1} aria-label="Resultado da cotação"><h2>Resultado da cotação</h2>
        {quote ? <>
          <p>{quote.product.name} · {quote.product.units} un. · {quote.product.channel}</p>
          <div className="quote-price"><span>Preço sugerido por peça</span><strong>{money(quote.result.unitSale)}</strong></div>
          <dl className="quote-key-values">
            <div><dt>Sobra estimada por peça</dt><dd>{money(quote.result.unitProfit)}</dd></div>
            {quote.product.units > 1 && <div><dt>Sobra estimada no lote</dt><dd>{money(quote.result.profit)}</dd></div>}
            <div><dt>Mínimo para cobrir os custos por peça</dt><dd>{money(quote.result.breakEvenUnit)}</dd></div>
          </dl>
          {quote.result.unitList > quote.result.unitSale &&
            <p>Preço antes do desconto: <strong>{money(quote.result.unitList)}</strong> por peça.</p>}
          <p>Taxa aplicada <strong>{feeLabel(quote.rate)}</strong> por pedido.</p>
          <div className="row">{quote.product.estimated && <Tag>Custo estimado</Tag>}{quote.product.taxPending && <Tag>Taxas não confirmadas</Tag>}</div>
          <details className="quote-options"><summary>Ver composição do preço</summary><QuoteDetails result={quote.result} /></details>
          <p aria-live="polite">{quote.status === 'saved' ? 'Cotação salva no catálogo.'
            : quote.status === 'saving' ? 'Salvando no catálogo…' : 'A cotação ainda não foi salva.'}</p>
          <div className="row">
            <Button variant="primary" onClick={() => void copyPrice(quote.result.unitList)}>
              <Copy /> {quote.result.unitList > quote.result.unitSale ? 'Copiar preço de tabela' : 'Copiar preço'}
            </Button>
            {quote.status === 'saved' && <>
              <Button onClick={() => openPhoto(quote.product)}><ImagePlus /> Adicionar foto</Button>
              <Button onClick={showCatalog}><Package /> Ver catálogo</Button>
            </>}
            {quote.status === 'retry' && <Button variant="primary" disabled={busy} onClick={() => void retry(quote)}>Tentar salvar</Button>}
            <Button onClick={() => {
              formPanel.current?.scrollIntoView({ block: 'start' });
              formPanel.current?.focus({ preventScroll: true });
            }}><Pencil /> Editar lote</Button>
          </div>
          <p aria-live="polite">{copyStatus}</p>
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
