'use client';

import { useState, type ChangeEvent } from 'react';
import { defaultDirect, withTax, type FilamentType } from '../catalog';
import type { Data, Order, OrderProfitReview, QuoteInputs, SupplyUsage } from '../data';
import { decimal, money } from '../format';
import { defaultNuvemshop, nuvemshopRate, type NuvemshopPayment, type NuvemshopProfile } from '../nuvemshop';
import { calculateOrderProfit, prepareOrderProfit } from '../order-profit';
import { hasPrintedWeight, printingMinutes } from '../pricing';
import { orderFailures } from '../supplies';
import { colorFields, colorInputs, colorRolls, FilamentColors } from './filament-colors';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { feeLabel, NuvemshopFees, nuvemshopPaymentOptions } from './nuvemshop-fees';
import { SupplyUsageFields } from './supply-usage';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Numeric, Select, Submit, submitData } from './ui/form';

export function OrderProfitDialog({ order, data, busy, save, onClose, reload }: {
  order: Order; data: Data; busy: boolean; save: Save; onClose: () => void; reload?: () => void;
}) {
  const [source] = useState(() => prepareOrderProfit(order, data));
  const inputs = source.inputs;
  const [supplies, setSupplies] = useState<SupplyUsage[]>(inputs?.supplies ?? []);
  const reviewed = order.profitReview;
  const sourceShop = inputs?.shop;
  const [printerId, setPrinterId] = useState(source.printerId);
  const [channelId, setChannelId] = useState(source.channelId);
  const [filamentType, setFilamentType] = useState<FilamentType>(source.filament.type);
  const [profile, setProfile] = useState(sourceShop?.profile ?? data.settings.nuvemshop ?? defaultNuvemshop);
  const [payment, setPayment] = useState<NuvemshopPayment>(sourceShop?.payment ?? 'card');
  const method = profile.plan === 'comeco' && payment === 'external' ? 'card' : payment;
  const [externalConfirmed, setExternalConfirmed] = useState(sourceShop?.externalConfirmed ?? false);
  const [shopChanged, setShopChanged] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState(() => (source.materials ?? [{ grams: 0, purge: 0 }]).map((_, index) => String(index)));
  const [colors, setColors] = useState<Record<string, string | undefined>>(() => source.materials
    ? colorFields(source.materials, source.materials.map((_, index) => String(index)))
    : { 'grams-0': source.grams === undefined ? '' : String(Number(source.grams.toFixed(4))),
      filamentPrice: source.filament.type === 'other' ? String(source.filament.pricePerKg) : '' });
  const rolls = colorRolls(data.supplies, source.materials);
  const lost = orderFailures(order);
  const [fields, setFields] = useState({
    hours: source.minutes === undefined ? '' : String(Math.floor(source.minutes / 60)),
    minutes: source.minutes === undefined ? '' : String(source.minutes % 60),
    labor: String(inputs?.labor ?? 0), packaging: String(inputs?.packaging ?? data.settings.defaultPackaging ?? 0),
    finishing: String(inputs?.finishing ?? data.settings.defaultFinishing ?? 0), extras: String(inputs?.extras ?? 0),
    installment: String(sourceShop?.payment === 'card' ? sourceShop.additional : 0),
    'external-percent': sourceShop?.payment === 'external' ? String(sourceShop.additional) : '',
    'external-fixed': sourceShop?.payment === 'external' ? String(sourceShop.fixed) : ''
  });

  const printers = data.printers.filter(item => !item.archived || item.id === source.printerId);
  if (reviewed && !printers.some(item => item.id === reviewed.printer.id)) printers.push(reviewed.printer);
  const printer = reviewed?.printer.id === printerId ? reviewed.printer : printers.find(item => item.id === printerId);
  const actualChannels = data.channels.filter(item => item.id !== 'direct' && (!item.archived || `custom:${item.id}` === source.channelId));
  const channels = [{ id: 'direct', name: 'Venda direta' }, { id: 'nuvemshop', name: 'Nuvemshop' },
    ...actualChannels.map(item => ({ id: `custom:${item.id}`, name: item.name + (item.archived ? ' (arquivado)' : '') }))];
  if (reviewed && !channels.some(option => option.id === reviewed.inputs.channelId)) {
    channels.push({ id: reviewed.inputs.channelId, name: reviewed.rate.name });
  }
  const selectedChannel = channels.some(option => option.id === channelId) ? channelId : '';

  function changeField(event: ChangeEvent<HTMLInputElement>) {
    const { name, value } = event.target;
    setFields(current => ({ ...current, [name]: value }));
    if (name === 'installment' || name === 'external-percent' || name === 'external-fixed') setShopChanged(true);
  }

  function field(name: keyof typeof fields) {
    return { name, value: fields[name], onChange: changeField };
  }

  function changePayment(value: NuvemshopPayment) {
    setPayment(value);
    setShopChanged(true);
  }

  function changeProfile(value: NuvemshopProfile) {
    setProfile(value);
    setShopChanged(true);
  }

  function estimate() {
    if (!printer || !selectedChannel || !colors['grams-0'] || (!fields.hours && !fields.minutes)) return null;
    const { filament, materials } = colorInputs(rows, colors, rolls, filamentType, source.filament);
    if (!hasPrintedWeight(materials)) throw new Error('Informe um peso maior que zero.');
    const minutes = printingMinutes(fields.hours, fields.minutes);
    const shop: QuoteInputs['shop'] = selectedChannel === 'nuvemshop' ? {
      profile, payment: method,
      additional: method === 'card' ? Number(fields.installment) : method === 'external' ? Number(fields['external-percent']) : 0,
      fixed: method === 'external' ? Number(fields['external-fixed']) : 0, externalConfirmed
    } : undefined;
    if (shop?.payment === 'external' && (!fields['external-percent'] || !fields['external-fixed'])) {
      throw new Error('Informe as taxas do provedor, incluindo R$ 0 quando não houver tarifa fixa.');
    }
    const baseRate = reviewed?.inputs.channelId === selectedChannel && (!shop || !shopChanged) ? reviewed.rate
      : shop ? nuvemshopRate(shop.payment === 'external' ? { ...profile, confirmed: externalConfirmed } : profile,
        shop.payment, shop.additional, shop.fixed)
      : selectedChannel === 'direct' ? data.channels.find(item => item.id === 'direct') ?? defaultDirect
      : actualChannels.find(item => `custom:${item.id}` === selectedChannel);
    if (!baseRate) return null;
    // A saved review already carries its taxes.
    const rate = baseRate === reviewed?.rate ? baseRate : withTax({
      name: baseRate.name, fee: baseRate.fee, fixed: baseRate.fixed, confirmed: baseRate.confirmed
    }, data.settings.taxRate);

    const review: OrderProfitReview = {
      units: order.units, printer, energy: reviewed?.energy ?? data.settings.energy, rate,
      inputs: {
        printerId: printer.id, channelId: selectedChannel, minutes, materials, filament,
        labor: Number(fields.labor), extras: Number(fields.extras),
        ...(inputs?.laborMinutes && inputs.laborRate ? { laborMinutes: inputs.laborMinutes, laborRate: inputs.laborRate } : {}),
        packaging: Number(fields.packaging), finishing: Number(fields.finishing),
        waste: 0, target: 0, mode: 'margin', discount: 0, shop, supplies: supplies.length ? supplies : undefined
      }
    };
    return { review, result: calculateOrderProfit(order, review, data.settings.minimumMargin) };
  }

  let estimateResult: ReturnType<typeof estimate> = null;
  let message = '';
  try {
    estimateResult = estimate();
  } catch (error) {
    message = error instanceof Error ? error.message : 'Confira os valores informados.';
  }

  async function saveProfit() {
    if (busy || !estimateResult) return;
    const profitReview = estimateResult.review;
    const orders = data.orders.map(item => item.id === order.id ? { ...item, profitReview } : item);
    setFailed(false);
    if (await save({ ...data, orders }, 'Conferência de lucro salva.')) onClose();
    else setFailed(true);
  }

  return <CatalogDialog title="Conferir lucro" onClose={onClose}>
    <p><strong>{order.name}</strong> · {order.units} un. · {money(order.total)} combinados</p>
    <form className="order-profit-form" onSubmit={submitData(saveProfit)}>
      {reviewed && reviewed.units !== order.units
        ? <p className="order-profit-notice">A quantidade mudou desde a última conferência. Revise o peso e o tempo do lote.</p>
        : source.scaled && <p className="order-profit-notice">Peso e tempo sugeridos para esta quantidade. Confira o consumo do lote.</p>}
      <FilamentColors rows={rows} fields={colors} rolls={rolls} type={filamentType} onType={setFilamentType} onRows={setRows}
        firstLabel="Peso total usado (g)" hint={false}
        onField={(name, value) => setColors(({ [name]: _old, ...current }) => value === undefined ? current : { ...current, [name]: value })} />
      <fieldset className="quote-duration">
        <legend>Tempo total de impressão</legend>
        <div className="fields">
          <Numeric label="Horas" {...field('hours')} step={1} required={false} />
          <Numeric label="Minutos" {...field('minutes')} step={1} max={59} required={false} />
        </div>
      </fieldset>
      <p>Inclua no peso e no tempo os suportes e a purga. As falhas registradas em <strong>Falhou</strong> entram à parte, abaixo.</p>
      <div className="fields order-profit-channel">
        <Select label="Canal da venda" value={selectedChannel} required
          options={selectedChannel ? channels : [{ id: '', name: 'Selecione um canal' }, ...channels]}
          onChange={event => setChannelId(event.target.value)} />
        {selectedChannel === 'nuvemshop' && <Select label="Pagamento" value={method} options={nuvemshopPaymentOptions(profile.plan)}
          onChange={event => changePayment(event.target.value as NuvemshopPayment)} />}
      </div>
      {!printer && <Select label="Impressora" value="" required
        options={[{ id: '', name: printers.length ? 'Selecione uma impressora' : 'Cadastre ou reative uma impressora' }, ...printers]}
        onChange={event => setPrinterId(event.target.value)} />}
      {(data.supplies.length > 0 || supplies.length > 0) && <SupplyUsageFields supplies={data.supplies} uses={supplies}
        units={order.units} onChange={setSupplies} />}
      {estimateResult ? <div className="order-profit-summary" aria-live="polite">
        <dl>
          <div><dt>Custo de produção</dt><dd>{money(estimateResult.result.cost)}</dd></div>
          {lost.count > 0 && <div><dt>Perdas com falhas</dt><dd>{money(lost.cost)}</dd></div>}
          <div><dt>Taxas da venda</dt><dd>{money(estimateResult.result.fees)}</dd></div>
          <div className={estimateResult.result.profit - lost.cost < 0 ? 'order-profit-loss' : 'order-profit-gain'}>
            <dt>Lucro estimado</dt><dd>{money(estimateResult.result.profit - lost.cost)}</dd>
          </div>
          <div><dt>Margem</dt><dd>{estimateResult.result.revenue > 0
            ? `${decimal((estimateResult.result.profit - lost.cost) / estimateResult.result.revenue * 100)}%` : '—'}</dd></div>
        </dl>
        <div className="row">
          {!estimateResult.review.rate.confirmed && <Tag>Taxas a confirmar · {feeLabel(estimateResult.review.rate)}</Tag>}
          {estimateResult.review.printer.estimated && <Tag neutral>Custo da impressora estimado</Tag>}
        </div>
      </div> : message && <p className="status error" role="alert">{message}</p>}
      <details className="quote-options" open={selectedChannel === 'nuvemshop' && method === 'external' ? true : undefined}>
        <summary>Impressora, custos e taxas</summary>
        {printer && <Select label="Impressora" value={printerId} options={printers} onChange={event => setPrinterId(event.target.value)} />}
        <div className="fields">
          <Numeric label="Mão de obra do lote (R$)" {...field('labor')} required={false} step={0.01} />
          <Numeric label="Embalagem por peça (R$)" {...field('packaging')} required={false} step={0.01} />
          <Numeric label="Acabamento por peça (R$)" {...field('finishing')} required={false} step={0.01} />
          <Numeric label="Outros custos do lote (R$)" {...field('extras')} required={false} step={0.01} />
        </div>
        {selectedChannel === 'nuvemshop' && <NuvemshopFees context="encomenda" profile={profile} method={method}
          installment={fields.installment} externalPercent={fields['external-percent']} externalFixed={fields['external-fixed']}
          externalConfirmed={externalConfirmed} onInput={changeField} onMethod={changePayment} onProfile={changeProfile}
          onExternalConfirmed={value => { setExternalConfirmed(value); setShopChanged(true); }} />}
      </details>
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p>
        <Button onClick={reload}>Recarregar no formulário</Button>
      </div> : failed && <p className="status error" role="alert">Não foi possível salvar a conferência. Tente novamente.</p>}
      <Submit busy={busy || !estimateResult}>Salvar conferência</Submit>
    </form>
  </CatalogDialog>;
}
