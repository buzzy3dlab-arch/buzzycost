'use client';

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Check, ClipboardList, Copy, FileText, ImagePlus, MessageCircle, Package, Plus, X } from 'lucide-react';
import type { Data, OrderItem, Product, QuoteInputs, Supply, SupplyUsage } from '../data';
import { defaultDirect, FILAMENT_PRICE_PER_KG, filamentNames, filamentPresetPrices, filamentTypes, laborCost, makePricingInput,
  MAX_FILAMENT_PRICE_PER_KG, quoteFilament, registerQuote, withTax, type FilamentType } from '../catalog';
import { decimal, displayDate, money, text, today } from '../format';
import { calculateQuote, evaluateSale, hasPrintedWeight, printingMinutes, profitPerPrintHour, quoteCopySafety, type PricingResult } from '../pricing';
import { defaultNuvemshop, nuvemshopRate, type NuvemshopPayment, type NuvemshopProfile } from '../nuvemshop';
import type { QuoteDraft } from '../quote-draft';
import { combineSeeds, proposalDates, proposalMessage, proposalNumber, quickProposal, type ProposalSeed } from '../proposals';
import { emptyBasket, seedOrderItems, type Basket } from '../basket';
import { findCustomer, whatsappLink } from '../customers';
import { CustomerOptions } from './customers';
import { allowQuoteCopy, CopyQuote } from './copy-quote';
import { feeLabel, NuvemshopFees, nuvemshopPaymentOptions } from './nuvemshop-fees';
import { QuoteInsights } from './quote-insights';
import { SupplyUsageFields } from './supply-usage';
import { rollPricePerKg } from '../supplies';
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
/** Cost per kg of a registered roll: its last purchase, else the preset of its type. */
const rollPrice = (roll: Supply) => Math.min(MAX_FILAMENT_PRICE_PER_KG, rollPricePerKg(roll) ??
  (roll.filamentType && roll.filamentType !== 'other' ? filamentPresetPrices[roll.filamentType] : FILAMENT_PRICE_PER_KG));
const priceForCopy = new Intl.NumberFormat('pt-BR', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
}).format;

export function Pricing({ data, busy, save, showCatalog, openPhoto, repriceProduct, active, showPrinters, showSupplies, newPrice, restoredDraft, onDraftChange, createProposal,
  createOrder, notice, openProposal, basket, onBasket, nextPiece, createBasketOrder }: {
  createOrder: (product: Product, customer?: string) => void; notice?: ReactNode; openProposal: (id: string) => void;
  basket: Basket; onBasket: (basket: Basket) => void; nextPiece: () => void;
  createBasketOrder: (items: OrderItem[], customer?: string) => void;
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
      [`grams-${index}`, String(material.grams)], [`purge-${index}`, String(material.purge)],
      ...('supplyId' in material && material.supplyId ? [[`roll-${index}`, material.supplyId]] : [])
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
  const filamentRolls = data.supplies.filter(supply => supply.filamentType &&
    (!supply.archived || restored?.materials.some(material => material.supplyId === supply.id)));
  const rollLabel = (roll: (typeof filamentRolls)[number]) => {
    const price = rollPrice(roll);
    return `${roll.name}${roll.archived ? ' (arquivado)' : ''} · ${money(price)}/kg`;
  };
  const mainRoll = rollOf(rows[0]);
  const mainOptions = [...filamentRolls.map(roll => ({ id: roll.id, name: rollLabel(roll) })),
    ...filamentOptions.map(option => ({ id: `type:${option.id}`,
      name: filamentRolls.length && option.id !== 'other' ? option.name.replace(filamentNames[option.id], `${filamentNames[option.id]} genérico`) : option.name }))];
  const colorOptions = [{ id: '', name: 'Mesmo filamento da cor 1' }, ...filamentRolls.map(roll => ({ id: roll.id, name: rollLabel(roll) }))];
  const several = rows.length > 1;
  const [storedSave, setSaveState] = useState<SaveState | null>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const [quoteName, setQuoteName] = useState(restoredDraft?.name ?? repriceProduct?.name ?? '');
  const [targetId, setTargetId] = useState(restoredDraft?.productId ?? repriceProduct?.id ?? null);
  const quickCustomer = basket.customer;
  const setQuickCustomer = (customer: string) => onBasket({ ...basket, customer });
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
  }

  function updateField(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    const { name, value } = event.target;
    setFields(current => ({ ...current, [name]: value }));
  }

  function bind(name: string) {
    return { name, value: fields[name] ?? defaults[name] ?? '0', onChange: updateField };
  }

  /** The filament roll chosen for a color, when it is still registered. */
  function rollOf(row: string) {
    const id = fields[`roll-${row}`];
    return id ? filamentRolls.find(roll => roll.id === id) : undefined;
  }

  function chooseRoll(row: string, value: string) {
    resetActions();
    const roll = filamentRolls.find(item => item.id === value);
    if (row === rows[0] && !roll && value.startsWith('type:')) setFilamentType(value.slice(5) as FilamentType);
    if (row === rows[0] && roll?.filamentType) setFilamentType(roll.filamentType);
    setFields(current => ({ ...current, [`roll-${row}`]: roll ? roll.id : '' }));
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
    const materials = rows.map((id, index) => {
      const roll = rollOf(id);
      const price = roll && rollPrice(roll);
      return { grams: Number(fields[`grams-${id}`] ?? 0), purge: Number(fields[`purge-${id}`] ?? 0),
        ...(roll ? { supplyId: roll.id } : {}), ...(index > 0 && price ? { pricePerKg: price } : {}) };
    });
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
      filament: mainRoll?.filamentType ? { type: mainRoll.filamentType, pricePerKg: rollPrice(mainRoll) }
        : quoteFilament(filamentType, fields.filamentPrice),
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
  const pieceCount = basket.items.length + (quote ? 1 : 0);
  const sendLabel = pieceCount > 1 ? `Enviar orçamento (${pieceCount} peças) no WhatsApp` : 'Enviar orçamento no WhatsApp';
  const customerField = <>
    <Field label="Cliente" ref={customerInput} value={quickCustomer} maxLength={160} required={false} list="quick-customers"
      autoComplete="off" placeholder="Para enviar o orçamento"
      onChange={event => { event.stopPropagation(); setQuickCustomer(event.target.value); setQuickSent(null);
        event.target.setCustomValidity(''); }} />
    <CustomerOptions id="quick-customers" data={data} />
  </>;
  const sentNotice = quickSent && <p className={quickSent.failed ? 'status error' : 'quote-saved'} role="status">
    {quickSent.failed ? 'O WhatsApp abriu, mas o orçamento não foi salvo. Tente novamente.' : <>
      Orçamento {quickSent.label} salvo.{' '}
      <button type="button" className="link-button" onClick={() => openProposal(quickSent.id)}>Ver orçamento e PDF</button></>}
  </p>;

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

  /** The pieces to send: those already added plus the current calculation, if there is one. */
  function pieces() {
    const current = quote ? proposalSeed() : null;
    if (current && !current.name) {
      requestQuoteName();
      return null;
    }
    if (current && copySafety === 'loss') return null;
    const seeds = [...basket.items, ...(current ? [current] : [])];
    return seeds.length ? seeds : null;
  }

  function startProposal() {
    const seeds = busy ? null : pieces();
    if (seeds) createProposal({ ...combineSeeds(seeds), customer: quickCustomer.trim() || undefined });
  }

  function addPiece() {
    const seed = quote && !busy ? proposalSeed() : null;
    if (!seed) return;
    if (!seed.name) return requestQuoteName();
    if (basket.items.length >= 49) return;
    onBasket({ ...basket, items: [...basket.items, seed] });
    nextPiece();
  }

  function orderPieces() {
    const seeds = busy ? null : pieces();
    if (seeds) createBasketOrder(seedOrderItems(seeds), quickCustomer.trim() || undefined);
  }

  /** Saves a proposal with the default dates and opens WhatsApp in the same click, so the browser allows the new tab. */
  async function sendQuickQuote() {
    const seeds = busy ? null : pieces();
    if (!seeds) return;
    const seed = combineSeeds(seeds);
    const customer = quickCustomer.trim();
    if (!customer) {
      customerInput.current?.setCustomValidity('Informe o cliente para enviar o orçamento.');
      customerInput.current?.reportValidity();
      customerInput.current?.focus();
      return;
    }
    const proposal = quickProposal(data, seed, customer, today(), crypto.randomUUID());
    const phone = findCustomer(data.customers, customer)?.phone;
    window.open(whatsappLink(proposalMessage(proposal, data.settings), phone), '_blank', 'noopener,noreferrer');
    const saved = await save({ ...data, proposals: [...data.proposals, proposal] }, `Orçamento ${proposalNumber(proposal)} salvo.`);
    setQuickSent({ id: proposal.id, label: proposalNumber(proposal), failed: !saved });
    if (saved && basket.items.length) onBasket(emptyBasket(customer));
  }

  async function saveQuote(form: FormData, _form: HTMLFormElement, submitter: HTMLElement | null) {
    const action = submitter instanceof HTMLButtonElement ? submitter.value : 'save';
    const makeNew = action === 'new';
    if (busy || !quote || saveState?.status === 'saving' || (saveState?.status === 'saved' && !makeNew)) return;
    const { inputs, result, channel, units, estimated } = quote;
    const name = text(form, 'name');
    if (!name) return;
    const withOrder = action === 'order';
    const updateId = !makeNew ? editTarget?.id : undefined;
    if (targetId && !updateId && !makeNew) return;

    const { product, products } = registerQuote(data.products, {
      name, units, channel: channel.name, estimated, taxPending: !channel.confirmed,
      date: today(), cost: result.cost, price: result.unitSale, fees: result.fees, inputs,
      ...(makeNew && editTarget?.description ? { description: editTarget.description } : {})
    }, crypto.randomUUID(), updateId);
    const pending: SaveState = { product, snapshot, status: 'saving' };
    setSaveState(pending);
    const saved = await save({ ...data, products }, updateId ? 'Cotação atualizada no catálogo.' : 'Cotação salva no catálogo.');
    if (saved) {
      cleanDraft.current = JSON.stringify({ ...draft, productId: product.id });
      setTargetId(product.id);
      if (product.id === targetId && draftJSON === cleanDraft.current) onDraftChange(null);
    }
    setSaveState(current => {
      if (current !== pending) return current;
      return { ...pending, status: saved ? 'saved' : 'retry' };
    });
    if (saved && withOrder) createOrder(product, quickCustomer.trim() || undefined);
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
        {/* Enter in a field saves to the catalog instead of triggering the first visible action. */}
        <button type="submit" value="save" hidden tabIndex={-1} aria-hidden="true" />
        <section className="panel pricing-quick" aria-label="Dados da impressão">
          <div className="fields quote-material">
            <Numeric label={several ? 'Peso da cor 1 (g)' : 'Peso do lote (g)'} {...bind('grams-0')} />
            <Select label={several ? 'Filamento da cor 1' : 'Filamento'} value={mainRoll?.id ?? `type:${filamentType}`} options={mainOptions}
              onChange={event => chooseRoll(rows[0], event.target.value)} />
          </div>
          {!mainRoll && filamentType === 'other' && <Numeric label="Valor do filamento (R$/kg)" {...bind('filamentPrice')}
            min={0.01} max={MAX_FILAMENT_PRICE_PER_KG} step={0.01} />}
          {rows.slice(1).map((id, i) => <div className="quote-color" key={id}>
            <div className="fields quote-material">
              <Numeric label={`Peso da cor ${i + 2} (g)`} {...bind(`grams-${id}`)} required={false} />
              <Select label={`Filamento da cor ${i + 2}`} value={rollOf(id)?.id ?? ''} options={colorOptions}
                onChange={event => chooseRoll(id, event.target.value)} />
            </div>
            {Number(fields[`purge-${id}`]) > 0 && <Numeric label={`Purga da cor ${i + 2} (g)`} {...bind(`purge-${id}`)} required={false} />}
            <button type="button" className="quote-color-remove" aria-label={`Remover cor ${i + 2}`} onClick={() => {
              setRows(current => current.filter(item => item !== id));
              setFields(({ [`grams-${id}`]: _grams, [`purge-${id}`]: _purge, [`roll-${id}`]: _roll, ...remaining }) => remaining);
              resetActions();
            }}><X aria-hidden="true" /></button>
          </div>)}
          <div className="quote-color-add">
            <Button size="small" disabled={rows.length >= 32} onClick={() => {
              resetActions();
              setRows(current => [...current, crypto.randomUUID()]);
            }}><Plus aria-hidden="true" /> Outra cor</Button>
            <small>{several ? 'Informe o peso de cada cor como o fatiador mostra, com a purga.'
              : 'Peça com várias cores? Informe o peso de cada uma.'}
              {mainRoll ? ' O estoque de cada rolo baixa quando a encomenda entra em produção.' : ''}</small>
          </div>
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
          {basket.items.length > 0 && <div className="basket" aria-label="Peças do orçamento">
            <div className="basket-head">
              <h3>Orçamento com {pieceCount} {pieceCount === 1 ? 'peça' : 'peças'}</h3>
              <button type="button" className="link-button" disabled={busy}
                onClick={() => window.confirm('Tirar todas as peças já adicionadas?') && onBasket(emptyBasket(quickCustomer))}>Esvaziar</button>
            </div>
            <ol>{basket.items.map((item, index) => <li key={index}>
              <span>{item.units}× {item.name}</span><small>{money(Math.round(item.unitPrice * 100) * item.units / 100)}</small>
              <button type="button" className="basket-remove" aria-label={`Tirar ${item.name} do orçamento`} disabled={busy}
                onClick={() => onBasket({ ...basket, items: basket.items.filter((_, position) => position !== index) })}><X aria-hidden="true" /></button>
            </li>)}
            {quote && <li className="basket-current"><span>+ esta cotação{quoteName.trim() ? `: ${quoteName.trim()}` : ''}</span>
              <small>{money(quote.result.revenue)}</small></li>}</ol>
            {!quote && <>
              <p>Calcule a próxima peça aqui em cima ou envie só estas.</p>
              <div className="quote-names">{customerField}</div>
              <div className="quote-main-actions">
                <Button variant="primary" disabled={busy} onClick={() => void sendQuickQuote()}>
                  <MessageCircle aria-hidden="true" /> {sendLabel}</Button>
                <Button disabled={busy} onClick={orderPieces}><ClipboardList aria-hidden="true" /> Criar encomenda</Button>
                <Button disabled={busy} onClick={startProposal}><FileText aria-hidden="true" /> Orçamento com PDF</Button>
              </div>
              {sentNotice}
            </>}
          </div>}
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
              <div className="quote-names">
                <Field label="Nome da peça" name="name" required maxLength={160} ref={nameInput} value={quoteName}
                  onChange={event => setQuoteName(event.target.value)} />
                {customerField}
              </div>
              <div className="quote-main-actions">
                <Button variant="primary" className="quote-primary-save" disabled={busy || saveState?.status === 'saving' || copySafety === 'loss'}
                  onClick={() => void sendQuickQuote()}>
                  <MessageCircle aria-hidden="true" /> {sendLabel}</Button>
                {basket.items.length > 0 ? <Button onClick={orderPieces} disabled={busy}>
                  <ClipboardList aria-hidden="true" /> Criar encomenda ({pieceCount} peças)</Button>
                : saveState?.status === 'saved'
                  ? <Button onClick={() => createOrder(saveState.product, quickCustomer.trim() || undefined)}>
                    <ClipboardList aria-hidden="true" /> Criar encomenda</Button>
                  : <Button type="submit" value="order" disabled={busy || saveState?.status === 'saving' || Boolean(targetId && !editTarget)}>
                    <ClipboardList aria-hidden="true" /> Criar encomenda</Button>}
                {saveState?.status === 'saved'
                  ? <span className="quote-saved" role="status"><Check aria-hidden="true" /> Salvo no catálogo</span>
                  : (!targetId || editTarget) && <Button type="submit" value="save" disabled={busy || saveState?.status === 'saving'}>
                    <Package aria-hidden="true" /> {saveState?.status === 'saving' ? 'Salvando…' : editTarget ? 'Atualizar no catálogo' : 'Salvar no catálogo'}</Button>}
                <Button className="quote-add-piece" disabled={busy} onClick={addPiece}>
                  <Plus aria-hidden="true" /> Adicionar outra peça ao orçamento</Button>
              </div>
              <small className="quote-hint">O orçamento é enviado com entrega em {displayDate(quickDates.dueDate)} e validade até{' '}
                {displayDate(quickDates.validUntil)} e fica salvo em Orçamentos.</small>
              {sentNotice}
              {targetId && !editTarget && <p>Esta cotação saiu do catálogo. Você pode salvar o rascunho como nova cotação.</p>}
              {saveState?.status === 'retry' && <p role="status">Cotação ainda não salva. Tente novamente.</p>}
              <details className="quote-more">
                <summary>Mais ações</summary>
                <div className="row">
                  <CopyQuote name={quoteName} units={quote.units} unitPrice={quote.result.unitSale} safety={copySafety}
                    onMissingName={requestQuoteName} label="Copiar texto do orçamento" />
                  <Button disabled={busy || saveState?.status === 'saving'} onClick={startProposal}>
                    <FileText aria-hidden="true" /> Orçamento com PDF e ajustes</Button>
                  {targetId && <Button type="submit" value="new" disabled={busy || saveState?.status === 'saving'}>
                    <Plus aria-hidden="true" /> Salvar como nova peça</Button>}
                  {saveState?.status === 'saved' && <Button onClick={() => openPhoto(saveState.product)}>
                    <ImagePlus aria-hidden="true" /> Adicionar foto</Button>}
                  <Button onClick={showCatalog}><Package aria-hidden="true" /> Ver catálogo</Button>
                </div>
              </details>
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
            : <>{basket.items.length === 0 && sentNotice}
              <p className="empty">{basket.items.length ? 'Informe o peso e o tempo da próxima peça.'
                : 'Os valores aparecem assim que o peso, o tempo e o canal estiverem preenchidos.'}</p></>}
        </section>
        <details className="panel pricing-options">
          <summary>Mais opções</summary>
          {printer && printerOptions.length > 1 &&
            <Select label="Impressora" {...bind('printer')} options={printerOptions} />}
          <p>Informe o peso do fatiador com suportes e purga. Escolhendo um rolo cadastrado em Insumos, o valor por kg vem da última compra dele.</p>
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
            <summary>Margem, desconto e purga</summary>
            <div className="fields">
              <Select label="Método" {...bind('mode')} options={[{ id: 'margin', name: 'Margem sobre a venda' }, { id: 'markup', name: 'Markup sobre o custo' }]} />
              <Numeric label="Meta (%)" {...bind('target')} max={10000} step={0.01} />
              <Numeric label="Desconto previsto (%)" {...bind('discount')} max={99.99} step={0.01} required={false} />
            </div>
            <Numeric label="Purga extra (g)" {...bind('purge-0')} required={false} />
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
