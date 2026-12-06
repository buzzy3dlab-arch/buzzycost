'use client';

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ClipboardList, Copy, FileText, ImagePlus, MessageCircle, Package, Plus, X } from 'lucide-react';
import type { Data, Product, QuoteInputs, SupplyUsage } from '../data';
import { defaultDirect, filamentNames, filamentPresetPrices, filamentTypes, laborCost, makePricingInput,
  MAX_FILAMENT_PRICE_PER_KG, quoteFilament, registerQuote, withTax, type FilamentType } from '../catalog';
import { decimal, displayDate, formatQuoteMessage, money, text, today } from '../format';
import { calculateQuote, evaluateSale, hasPrintedWeight, printingMinutes, profitPerPrintHour, quoteCopySafety, type PricingResult } from '../pricing';
import { defaultNuvemshop, nuvemshopRate, type NuvemshopPayment, type NuvemshopProfile } from '../nuvemshop';
import type { QuoteDraft } from '../quote-draft';
import { proposalDates, proposalMessage, proposalNumber, quickProposal, type ProposalSeed } from '../proposals';
import { findCustomer, whatsappLink } from '../customers';
import { CustomerOptions } from './customers';
import { allowQuoteCopy, CopyQuote, QuoteCopyFeedback } from './copy-quote';
import { feeLabel, NuvemshopFees, nuvemshopPaymentOptions } from './nuvemshop-fees';
import { QuoteInsights } from './quote-insights';
import { SupplyUsageFields } from './supply-usage';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Tag } from './ui/display';
import { Field, Numeric, Select, submitData } from './ui/form';

type SaveState = { product: Product; snapshot: string; status: 'saving' | 'saved' | 'retry' };

const legacyShopPayments = new Map<string, NuvemshopPayment>([
  ['Nuvemshop · Cartão', 'card'], ['Nuvemshop · Pix', 'pix'], ['Nuvemshop · Boleto', 'boleto'],
  ['Nuvemshop · Outro pagamento', 'external']
]);
const filamentOptions = filamentTypes.map(id => ({
  id, name: id === 'other' ? filamentNames[id] : `${filamentNames[id]} · R$ ${filamentPresetPrices[id]}/kg`
}));
const priceForCopy = new Intl.NumberFormat('pt-BR', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
}).format;

export function Pricing({ data, busy, save, showCatalog, openPhoto, repriceProduct, active, showPrinters, showSupplies, newPrice, restoredDraft, onDraftChange, createProposal,
  createOrder, notice, openProposal }: {
  createOrder: (product: Product) => void; notice?: ReactNode; openProposal: (id: string) => void;
  data: Data; busy: boolean; save: Save; showCatalog: () => void; openPhoto: (product: Product) => void;
  repriceProduct: Product | null; active: boolean; showPrinters: () => void; newPrice: () => void;
  showSupplies: () => void;
  restoredDraft: QuoteDraft | null; onDraftChange: (draft: QuoteDraft | null) => void;
  createProposal: (seed: ProposalSeed) => void;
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
  const [where, setWhere] = useState(restoredDraft?.channel ?? initialWhere);
  const [supplyUses, setSupplyUses] = useState<SupplyUsage[]>(restoredDraft?.supplies ?? restored?.supplies ?? []);
  const [filamentType, setFilamentType] = useState<FilamentType>(restoredDraft?.filamentType ?? restored?.filament?.type ?? 'pla');
  const [editedShopProfile, setShopProfile] = useState<NuvemshopProfile | null>(restoredDraft?.shopProfile ?? null);
  const shopProfile = editedShopProfile ?? restoredShop?.profile ?? currentShop;
  const [selectedPayment, setShopPayment] = useState<NuvemshopPayment>(
    restoredDraft?.payment ?? restoredShop?.payment ?? (initialWhere === 'nuvemshop' ? legacyPayment : undefined) ?? 'card'
  );
  const shopPayment = selectedPayment === 'external' && shopProfile.plan === 'comeco' ? 'card' : selectedPayment;
  const [rows, setRows] = useState(() => restoredDraft?.rows ?? (restored?.materials ?? [{ grams: '', purge: 0 }])
    .map((_, index) => String(index)));
  const [fields, setFields] = useState<Record<string, string>>(() => restoredDraft?.fields ?? ({
    units: String(repriceProduct?.units ?? 1),
    filamentPrice: restored?.filament?.type === 'other' ? String(restored.filament.pricePerKg) : '',
    hours: restored ? String(Math.floor(restored.minutes / 60)) : '',
    minutes: restored ? String(restored.minutes % 60) : '',
    ...(restored && { printer: restored.printerId }),
    labor: String(restored?.labor ?? 0),
    laborMinutes: String(restored?.laborMinutes ?? 0),
    ...(restored && { packaging: String(restored.packaging), finishing: String(restored.finishing ?? 0),
      target: String(restored.target) }),
    extras: String(restored?.extras ?? 0), waste: String(restored?.waste ?? 0),
    mode: restored?.mode ?? 'margin',
    discount: String(restored?.discount ?? 0),
    installment: String(restoredShop?.payment === 'card' ? restoredShop.additional : 0),
    'external-percent': restoredShop?.payment === 'external' ? String(restoredShop.additional) : '',
    'external-fixed': restoredShop?.payment === 'external' ? String(restoredShop.fixed) : '',
    ...Object.fromEntries((restored?.materials ?? [{ grams: '', purge: 0 }]).flatMap((material, index) => [
      [`grams-${index}`, String(material.grams)], [`purge-${index}`, String(material.purge)]
    ]))
  }));
  const [externalConfirmed, setExternalConfirmed] = useState(restoredDraft?.externalConfirmed ?? restoredShop?.externalConfirmed ?? false);
  const channels = [{ id: 'direct', name: 'Venda direta' }, { id: 'nuvemshop', name: 'Nuvemshop' },
    ...data.channels.filter(item => item.id !== 'direct' && (!item.archived ||
      initialWhere === `custom:${item.id}`)).map(item => ({
      id: `custom:${item.id}`,
      name: (item.name === 'Nuvemshop' ? 'Nuvemshop (personalizado)' : item.name) + (item.archived ? ' (arquivado)' : '')
    }))];
  const activeChannel = channels.some(channel => channel.id === where) ? where : '';
  const printers = data.printers.filter(item => !item.archived || item.id === restored?.printerId);
  const printerOptions = printers.map(item => ({ ...item, name: item.archived ? `${item.name} (arquivada)` : item.name }));
  const defaultPrinter = printers.find(item => item.id === data.settings.defaultPrinterId) ?? printers[0];
  const printerId = fields.printer ?? defaultPrinter?.id ?? '';
  const printer = printers.find(item => item.id === printerId);
  const defaults: Record<string, string> = {
    printer: printerId, target: String(data.settings.target), packaging: String(data.settings.defaultPackaging ?? 0),
    finishing: String(data.settings.defaultFinishing ?? 0)
  };
  const laborRate = data.settings.laborRate ?? 0;
  const [storedSave, setSaveState] = useState<SaveState | null>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const [combinedCopy, setCombinedCopy] = useState<{ content: string; copied: boolean } | null>(null);
  const [quoteName, setQuoteName] = useState(restoredDraft?.name ?? repriceProduct?.name ?? '');
  const [targetId, setTargetId] = useState(restoredDraft?.productId ?? repriceProduct?.id ?? null);
  const [quickCustomer, setQuickCustomer] = useState('');
  const [quickSent, setQuickSent] = useState<{ id: string; label: string; failed?: boolean } | null>(null);
  const customerInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const draft: QuoteDraft = {
    productId: targetId, name: quoteName, channel: where, filamentType, rows, fields, payment: selectedPayment,
    shopProfile: editedShopProfile, externalConfirmed, supplies: supplyUses
  };
  const draftJSON = JSON.stringify(draft);
  const cleanDraft = useRef(restoredDraft ? null : draftJSON);

  useEffect(() => {
    onDraftChange(draftJSON === cleanDraft.current ? null : JSON.parse(draftJSON) as QuoteDraft);
  }, [draftJSON, onDraftChange]);

  function resetActions() {
    setSaveState(null);
    setCopyStatus('');
    setCombinedCopy(null);
  }

  function updateField(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    const { name, value } = event.target;
    setFields(current => ({ ...current, [name]: value }));
  }

  function bind(name: string) {
    return { name, value: fields[name] ?? defaults[name] ?? '0', onChange: updateField };
  }

  function estimateShop() {
    const external = shopPayment === 'external';
    if (external && (!fields['external-percent'] || !fields['external-fixed'])) {
      throw new Error('Informe as taxas do provedor em Mais opções.');
    }
    const additional = external ? Number(fields['external-percent']) : shopPayment === 'card' ? Number(fields.installment) : 0;
    const fixed = external ? Number(fields['external-fixed']) : 0;
    const paymentProfile = external ? { ...shopProfile, confirmed: externalConfirmed } : shopProfile;
    const rate = nuvemshopRate(paymentProfile, shopPayment, additional, fixed);
    return { rate, options: { profile: shopProfile, payment: shopPayment, additional, fixed, externalConfirmed,
      customProfile: Boolean(editedShopProfile || restoredShop?.customProfile) } };
  }

  function estimate() {
    const target = fields.target ?? defaults.target;
    if (!printer || !activeChannel || !fields['grams-0'] || !fields.units || !target ||
        (!fields.hours && !fields.minutes)) return null;
    const materials = rows.map(id => ({ grams: Number(fields[`grams-${id}`] ?? 0), purge: Number(fields[`purge-${id}`] ?? 0) }));
    if (!hasPrintedWeight(materials)) throw new Error('Informe um peso maior que zero para calcular.');
    const minutes = printingMinutes(fields.hours, fields.minutes);
    const shop = activeChannel === 'nuvemshop' ? estimateShop() : undefined;
    const baseChannel = shop ? shop.rate
      : activeChannel === 'direct' ? direct : data.channels.find(item => `custom:${item.id}` === activeChannel);
    if (!baseChannel) return null;
    const channel = withTax(baseChannel, data.settings.taxRate);
    const units = Number(fields.units);
    if (units > 1e6 || Number(target) > 10000) throw new Error('Confira os limites da quantidade e da meta em Mais opções.');
    const inputs: QuoteInputs = {
      printerId: printer.id, channelId: activeChannel,
      minutes,
      filament: quoteFilament(filamentType, fields.filamentPrice),
      materials,
      mode: fields.mode === 'markup' ? 'markup' : 'margin',
      labor: Number(fields.labor), packaging: Number(fields.packaging ?? defaults.packaging),
      ...(laborRate > 0 && Number(fields.laborMinutes) > 0
        ? { laborMinutes: Number(fields.laborMinutes), laborRate } : {}),
      finishing: Number(fields.finishing ?? defaults.finishing),
      extras: Number(fields.extras),
      supplies: supplyUses.length ? supplyUses : undefined,
      waste: Number(fields.waste), target: Number(target), discount: Number(fields.discount),
      shop: shop?.options
    };
    const pricingInput = makePricingInput(inputs, units, printer, data.settings.energy, channel);
    const result = calculateQuote(pricingInput, data.settings.minimumMargin);
    return { inputs, pricingInput, result, units, channel, estimated: printer.estimated };
  }

  let quote: ReturnType<typeof estimate> = null;
  let error = '';
  try {
    quote = estimate();
  } catch (cause) {
    error = cause instanceof Error ? cause.message : 'Confira os dados do lote.';
  }
  const snapshot = quote ? JSON.stringify([quoteName, quote.units, quote.inputs, quote.channel, quote.result]) : '';
  const saveState = storedSave?.snapshot === snapshot ? storedSave : null;
  const negotiation = quote?.result.negotiationUnit;
  const negotiationProfit = quote && negotiation != null
    ? evaluateSale(negotiation, quote.units, quote.result.cost, quote.channel, quote.result.minimumMargin).unitProfit
    : null;
  const hourlyProfit = quote ? profitPerPrintHour(quote.result.profit, quote.pricingInput.hours) : null;
  const copySafety = quote ? quoteCopySafety(evaluateSale(quote.result.unitSale, quote.units, quote.result.cost,
    quote.channel, quote.result.minimumMargin)) : 'loss';
  const editTarget = data.products.find(item => item.id === targetId);
  const quickDates = proposalDates(data.settings, today());

  function proposalSeed(): ProposalSeed | null {
    if (!quote) return null;
    const product = saveState?.status === 'saved' ? saveState.product : editTarget;
    return {
      name: quoteName.trim(), unitPrice: quote.result.unitSale, units: quote.units,
      productId: product?.id, description: product?.description,
      productionPlan: { units: quote.units, inputs: quote.inputs },
      pricing: { cost: quote.result.cost, rate: quote.channel, minimumMargin: quote.result.minimumMargin }
    };
  }

  function startProposal() {
    const seed = proposalSeed();
    if (busy || !seed) return;
    createProposal(seed);
  }

  /** Saves a proposal with the default dates and opens WhatsApp in the same click, so the browser allows the new tab. */
  async function sendQuickQuote() {
    const seed = proposalSeed();
    if (busy || !seed || copySafety === 'loss') return;
    if (!seed.name) return requestQuoteName();
    const customer = quickCustomer.trim();
    if (!customer) {
      customerInput.current?.focus();
      customerInput.current?.reportValidity();
      return;
    }
    const proposal = quickProposal(data, seed, customer, today(), crypto.randomUUID());
    const phone = findCustomer(data.customers, customer)?.phone;
    window.open(whatsappLink(proposalMessage(proposal, data.settings), phone), '_blank', 'noopener,noreferrer');
    const saved = await save({ ...data, proposals: [...data.proposals, proposal] }, `Orçamento ${proposalNumber(proposal)} salvo.`);
    setQuickSent({ id: proposal.id, label: proposalNumber(proposal), failed: !saved });
  }

  async function saveQuote(form: FormData, _form: HTMLFormElement, submitter: HTMLElement | null) {
    const action = submitter instanceof HTMLButtonElement ? submitter.value : 'save';
    const makeNew = action === 'new';
    if (busy || !quote || saveState?.status === 'saving' || (saveState?.status === 'saved' && !makeNew)) return;
    const { inputs, result, channel, units, estimated } = quote;
    const name = text(form, 'name');
    if (!name) return;
    const withCopy = action === 'copy';
    const updateId = !makeNew ? editTarget?.id : undefined;
    if (targetId && !updateId && !makeNew) return;
    if (withCopy && !allowQuoteCopy(copySafety)) return;

    const { product, products } = registerQuote(data.products, {
      name, units, channel: channel.name, estimated, taxPending: !channel.confirmed,
      date: today(), cost: result.cost, price: result.unitSale, fees: result.fees, inputs,
      ...(makeNew && editTarget?.description ? { description: editTarget.description } : {})
    }, crypto.randomUUID(), updateId);
    const pending: SaveState = { product, snapshot, status: 'saving' };
    setSaveState(pending);
    const message = formatQuoteMessage(name, units, result.unitSale);
    const storing = save({ ...data, products }, updateId ? 'Cotação atualizada.' : 'Cotação salva no catálogo.');
    const copy = withCopy ? (async () => {
      try {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          // Request clipboard access while the click is active and release the text after the save succeeds.
          const content = storing.then(saved => {
            if (!saved) throw new Error('Cotação ainda não salva.');
            return new Blob([message], { type: 'text/plain' });
          });
          void content.catch(() => undefined);
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })]);
        } else if (await storing) {
          await navigator.clipboard.writeText(message);
        }
        return true;
      } catch {
        return false;
      }
    })() : null;
    const saved = await storing;
    if (saved) {
      cleanDraft.current = JSON.stringify({ ...draft, productId: product.id });
      setTargetId(product.id);
      if (product.id === targetId && draftJSON === cleanDraft.current) onDraftChange(null);
    }
    const copied = copy && await copy;
    setSaveState(current => {
      if (current !== pending) return current;
      return { ...pending, status: saved ? 'saved' : 'retry' };
    });
    if (saved && copy) setCombinedCopy({ content: message, copied: copied === true });
  }

  async function copyPrice(value: number) {
    if (!quote || !allowQuoteCopy(quoteCopySafety(evaluateSale(value, quote.units, quote.result.cost,
      quote.channel, quote.result.minimumMargin)))) return;
    try {
      await navigator.clipboard.writeText(priceForCopy(value));
      setCopyStatus('Preço copiado.');
    } catch {
      setCopyStatus('Use o valor exibido para copiar manualmente.');
    }
  }

  function requestQuoteName() {
    nameInput.current?.focus();
    nameInput.current?.reportValidity();
  }

  return <>
    <PageTitle active={active} className="pricing-title" title="Calculadora" description={restoredDraft && !saveState
      ? 'Rascunho recuperado neste aparelho.'
      : repriceProduct ? (restored ? `Recalculando ${repriceProduct.name}.` : 'Informe o peso e o tempo para recalcular esta peça.')
      : undefined}>
      <Button onClick={newPrice} disabled={busy}><Plus aria-hidden="true" /> Nova cotação</Button>
    </PageTitle>
    {notice}
    {!printers.length
      ? <section className="panel"><p>Cadastre ou reative uma impressora para calcular.</p>
        <Button onClick={showPrinters}>Ir para Impressoras</Button>
      </section>
      : <form className="pricing-grid" onSubmit={submitData(saveQuote)} onChange={resetActions}>
        <section className="panel pricing-quick" aria-label="Dados da impressão">
          <div className="fields quote-material">
            <Numeric label="Peso do lote (g)" {...bind('grams-0')} />
            <Select label="Filamento" value={filamentType} options={filamentOptions}
              onChange={event => setFilamentType(event.target.value as FilamentType)} />
          </div>
          {filamentType === 'other' && <Numeric label="Valor do filamento (R$/kg)" {...bind('filamentPrice')}
            min={0.01} max={MAX_FILAMENT_PRICE_PER_KG} step={0.01} />}
          <div className="fields quote-inputs">
            <fieldset className="quote-duration">
              <legend>Tempo do lote</legend>
              <div className="fields">
                <Numeric label="Horas" {...bind('hours')} step={1} required={false} />
                <Numeric label="Minutos" {...bind('minutes')} max={59} step={1} required={false} />
              </div>
            </fieldset>
            <Numeric label="Quantidade de peças" {...bind('units')} min={1} max={1e6} step={1} />
          </div>
          <div className="fields quote-channels">
            <Select label="Onde vai vender?" value={activeChannel} required
              options={activeChannel ? channels : [{ id: '', name: 'Selecione um canal' }, ...channels]}
              onChange={event => setWhere(event.target.value)} />
            {activeChannel === 'nuvemshop' && <Select label="Como o cliente vai pagar?" value={shopPayment}
              options={nuvemshopPaymentOptions(shopProfile.plan)}
              onChange={event => setShopPayment(event.target.value as NuvemshopPayment)} />}
          </div>
          {!printer && <Select label="Impressora" {...bind('printer')} value="" required
            options={[{ id: '', name: 'Selecione uma impressora' }, ...printerOptions]} />}
          <SupplyUsageFields supplies={data.supplies} uses={supplyUses} units={Number(fields.units)} openSupplies={showSupplies}
            onChange={uses => { resetActions(); setSupplyUses(uses); }} />
        </section>
        <section className="panel quote" aria-label="Resultado da cotação">
          <h2>Resultado da cotação</h2>
          {quote ? <>
            <div aria-live="polite" aria-atomic="true">
              <dl className="quote-key-values">
                <div><dt>Custo de produção por peça</dt><dd>{money(quote.result.unitCost)}</dd></div>
                <div className="quote-price"><dt>Preço ideal por peça</dt>
                  <dd>{money(quote.result.unitSale)}<small>Lucro estimado {money(quote.result.unitProfit)}</small></dd></div>
                <div className="quote-negotiation"><dt>Preço mínimo para negociar<small>Margem de {decimal(quote.result.minimumMargin)}%</small></dt>
                  <dd>{negotiation == null ? 'Indisponível' : money(negotiation)}
                    {negotiationProfit !== null && <small>Por peça · lucro estimado {money(negotiationProfit)}</small>}</dd></div>
              </dl>
            </div>
            <div className="row quote-assumptions">
              <p className="quote-total"><strong>{money(quote.result.revenue)} no total</strong> · {quote.units} {quote.units === 1 ? 'peça' : 'peças'}</p>
              {!quote.channel.confirmed && <Tag>Taxas a confirmar · {feeLabel(quote.channel)}</Tag>}
              {quote.estimated && <Tag neutral>Custo estimado</Tag>}
            </div>
            <div className="quote-actions">
              <Field label="Nome da peça" name="name" required maxLength={160} ref={nameInput} value={quoteName}
                onChange={event => setQuoteName(event.target.value)} />
              <div className="row">
                {saveState?.status === 'saved'
                  ? <CopyQuote name={quoteName} units={quote.units} unitPrice={quote.result.unitSale} safety={copySafety} onMissingName={requestQuoteName} />
                  : <>
                    <Button type="submit" value="copy" variant="primary" className="quote-primary-save"
                      disabled={busy || saveState?.status === 'saving' || copySafety === 'loss' || Boolean(targetId && !editTarget)}>
                      {saveState?.status === 'saving' ? 'Salvando…' : editTarget ? 'Atualizar e copiar orçamento' : 'Salvar e copiar orçamento'}
                    </Button>
                    {(!targetId || editTarget) && <Button type="submit" value="save"
                      disabled={busy || saveState?.status === 'saving'}>{editTarget ? 'Atualizar cotação' : 'Salvar no catálogo'}</Button>}
                  </>}
                {targetId && <Button type="submit" value="new" disabled={busy || saveState?.status === 'saving'}>
                  Salvar como nova cotação
                </Button>}
                <Button disabled={busy || saveState?.status === 'saving'} onClick={startProposal}>
                  <FileText aria-hidden="true" /> Gerar orçamento
                </Button>
              </div>
              <fieldset className="quick-quote">
                <legend>Orçamento rápido</legend>
                <div className="quick-quote-row">
                  <Field label="Cliente" ref={customerInput} value={quickCustomer} maxLength={160} required={false} list="quick-customers"
                    autoComplete="off" placeholder="Nome do cliente" aria-required="true"
                    onChange={event => { event.stopPropagation(); setQuickCustomer(event.target.value); setQuickSent(null);
                      event.target.setCustomValidity(''); }}
                    onInvalid={event => event.currentTarget.setCustomValidity('Informe o cliente.')} />
                  <CustomerOptions id="quick-customers" data={data} />
                  <Button variant="primary" disabled={busy || saveState?.status === 'saving' || copySafety === 'loss'}
                    onClick={() => {
                      if (!quickCustomer.trim()) customerInput.current?.setCustomValidity('Informe o cliente.');
                      void sendQuickQuote();
                    }}>
                    <MessageCircle aria-hidden="true" /> Enviar no WhatsApp</Button>
                </div>
                <small>Salva o orçamento com entrega em {displayDate(quickDates.dueDate)} e validade até {displayDate(quickDates.validUntil)}.
                  Ajuste os padrões em Configurações.</small>
                {quickSent && <p className={quickSent.failed ? 'status error' : 'quote-saved'} role="status">
                  {quickSent.failed ? 'O WhatsApp abriu, mas o orçamento não foi salvo. Tente novamente.' : <>
                    Orçamento {quickSent.label} salvo.{' '}
                    <button type="button" className="link-button" onClick={() => openProposal(quickSent.id)}>Ver orçamento e PDF</button></>}
                </p>}
              </fieldset>
              {targetId && !editTarget && <p>Esta cotação saiu do catálogo. Você pode salvar o rascunho como nova cotação.</p>}
              {saveState?.status === 'retry' && <p role="status">Cotação ainda não salva. Tente novamente.</p>}
              <QuoteCopyFeedback result={combinedCopy?.content === formatQuoteMessage(quoteName, quote.units, quote.result.unitSale)
                ? combinedCopy : null} />
              {saveState?.status === 'saved' && <div className="row">
                <span className="quote-saved" role="status">Salvo no catálogo</span>
                <Button variant="primary" onClick={() => createOrder(saveState.product)}><ClipboardList aria-hidden="true" /> Criar encomenda</Button>
                <Button onClick={() => openPhoto(saveState.product)}><ImagePlus aria-hidden="true" /> Adicionar foto</Button>
                <Button onClick={showCatalog}><Package aria-hidden="true" /> Ver catálogo</Button>
              </div>}
            </div>
            {hourlyProfit !== null && <dl className="quote-hourly"><div><dt>Lucro por hora de impressão</dt>
              <dd>{money(hourlyProfit)}/h<small>No preço ideal</small></dd></div></dl>}
            <QuoteInsights input={quote.pricingInput} result={quote.result} channel={quote.channel}
              direct={direct} shopRate={() => estimateShop().rate} quoteName={quoteName} onMissingName={requestQuoteName} />
            <details className="quote-options"><summary>Ver composição do preço</summary>
              <p>{quote.channel.name} · {feeLabel(quote.channel)} por pedido</p>
              <QuoteDetails result={quote.result} inputs={quote.inputs} units={quote.units} />
              <Button onClick={() => void copyPrice(quote.result.unitList)}>
                <Copy aria-hidden="true" /> {quote.result.unitList > quote.result.unitSale ? 'Copiar preço de tabela' : 'Copiar preço'}
              </Button>
              <p className="quote-feedback" aria-live="polite">{copyStatus}</p>
            </details>
          </> : error ? <p className="status error" role="alert">{error}</p>
            : <p className="empty">Os valores aparecem assim que o peso, o tempo e o canal estiverem preenchidos.</p>}
        </section>
        <details className="panel pricing-options">
          <summary>Mais opções</summary>
          {printer && printerOptions.length > 1 &&
            <Select label="Impressora" {...bind('printer')} options={printerOptions} />}
          <p>Informe o peso total do fatiador com suportes e purga. O valor por kg vale para todas as cores do lote.</p>
          {activeChannel === 'nuvemshop' && <NuvemshopFees profile={shopProfile} method={shopPayment}
            installment={fields.installment} externalPercent={fields['external-percent']}
            externalFixed={fields['external-fixed']} externalConfirmed={externalConfirmed} onInput={updateField}
            onExternalConfirmed={setExternalConfirmed} onMethod={setShopPayment} onProfile={setShopProfile} />}
          <details className="quote-options">
            <summary>Mão de obra, embalagem e outros custos</summary>
            <div className="fields">
              {laborRate > 0 && <Numeric label={`Trabalho manual do lote (min) · ${money(laborRate)}/h`}
                {...bind('laborMinutes')} step={1} max={60_000_000} required={false} />}
              <Numeric label="Mão de obra adicional do lote (R$)" {...bind('labor')} required={false} />
              <Numeric label="Embalagem por peça (R$)" {...bind('packaging')} required={false} />
              <Numeric label="Acabamento por peça (R$)" {...bind('finishing')} required={false} />
              <Numeric label="Outros custos do lote (R$)" {...bind('extras')} required={false} />
              <Numeric label="Reserva sobre custo de impressão (%)" {...bind('waste')} max={100} required={false} />
            </div>
            {laborRate === 0 && <p>Defina o valor da sua hora em Configurações para calcular a mão de obra pelo tempo de trabalho.</p>}
          </details>
          <details className="quote-options">
            <summary>Margem, desconto e cores</summary>
            <div className="fields">
              <Select label="Método" {...bind('mode')} options={[{ id: 'margin', name: 'Margem sobre a venda' }, { id: 'markup', name: 'Markup sobre o custo' }]} />
              <Numeric label="Meta (%)" {...bind('target')} max={10000} step={0.01} />
              <Numeric label="Desconto previsto (%)" {...bind('discount')} max={99.99} step={0.01} required={false} />
            </div>
            <div className="panel-head"><h2>Filamento adicional</h2>
              <Button disabled={rows.length >= 32} onClick={() => {
                resetActions();
                setRows(current => [...current, crypto.randomUUID()]);
              }}><Plus /> Adicionar cor</Button>
            </div>
            <p>Acrescente apenas o peso que ainda falta contabilizar no total do lote.</p>
            <Numeric label="Purga extra (g)" {...bind('purge-0')} required={false} />
            {rows.slice(1).map((id, i) => <fieldset className="material-color" key={id}>
              <legend>Cor extra {i + 1}</legend>
              <div className="fields">
                <Numeric label="Peças e suportes (g)" {...bind(`grams-${id}`)} required={false} />
                <Numeric label="Purga (g)" {...bind(`purge-${id}`)} required={false} />
              </div>
              <div className="row"><Button size="small" aria-label={`Remover cor extra ${i + 1}`} onClick={() => {
                setRows(current => current.filter(item => item !== id));
                setFields(({ [`grams-${id}`]: _grams, [`purge-${id}`]: _purge, ...remaining }) => remaining);
                resetActions();
              }}><X /> Remover cor</Button></div>
            </fieldset>)}
          </details>
        </details>
      </form>}
  </>;
}

function QuoteDetails({ result: r, inputs, units }: { result: PricingResult; inputs: QuoteInputs; units: number }) {
  return <dl>{[
    ['Preço de tabela (un. / lote)', `${money(r.unitList)} / ${money(r.list)}`],
    ['Receita do lote', money(r.revenue)],
    ...(inputs.filament ? [['Filamento (por kg)', `${filamentNames[inputs.filament.type]} · ${money(inputs.filament.pricePerKg)}`]] : []),
    ['Material com purga', money(r.material)], ['Energia', money(r.electricity)],
    ['Depreciação', money(r.depreciation)], ['Reserva', money(r.reserve)], ['Embalagens do lote', money(inputs.packaging * units)],
    ['Acabamento do lote', money((inputs.finishing ?? 0) * units)],
    ['Mão de obra do lote', money(inputs.labor + laborCost(inputs.laborMinutes, inputs.laborRate))],
    ...(inputs.supplies?.length ? [['Insumos do lote', money(r.supplyCost)]] : []),
    ['Custo do lote', money(r.cost)],
    ['Custo por unidade', money(r.unitCost)], ['Taxas do canal e impostos', money(r.fees)], ['Lucro por peça', money(r.unitProfit)],
    ['Lucro do lote', money(r.profit)], ['Preço para empatar (por peça)', money(r.breakEvenUnit)],
    ['Margem', `${decimal(r.margin)}%`], ['Markup efetivo', `${decimal(r.markup)}%`]
  ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
