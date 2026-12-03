import { useState } from 'react';
import type { Channel } from '../data';
import { decimal, money } from '../format';
import { calculateQuote, evaluateSale, profitPerPrintHour, quoteCopySafety, type PricingInput, type PricingResult } from '../pricing';
import { CopyQuote } from './copy-quote';
import { Tag } from './ui/display';
import { Field } from './ui/form';

type Rate = Omit<Channel, 'id'>;

export function QuoteInsights({ input, result, channel, direct, shopRate, quoteName, onMissingName }: {
  input: PricingInput; result: PricingResult; channel: Rate; direct: Rate; shopRate: () => Rate;
  quoteName: string; onMissingName: () => void;
}) {
  const [offer, setOffer] = useState('');
  const [compare, setCompare] = useState(false);
  const typedPrice = offer.trim();
  const offerPrice = Number(typedPrice.replace(',', '.'));
  const validOffer = /^\d+(?:[,.]\d{0,2})?$/.test(typedPrice) && offerPrice * input.units <= 1e12;
  const comparisonPrice = validOffer ? offerPrice : result.unitSale;
  const sale = validOffer ? evaluateSale(offerPrice, input.units, result.cost, channel, result.minimumMargin) : null;
  const hourlyProfit = sale ? profitPerPrintHour(sale.profit, input.hours) : null;
  const marginLabel = `${decimal(result.minimumMargin)}% de margem`;
  let shop: Rate | undefined;
  let shopError = '';
  if (compare) {
    try {
      shop = shopRate();
    } catch (error) {
      shopError = error instanceof Error ? error.message : 'Confira as taxas em Mais opções.';
    }
  }

  return <>
    <details className="quote-options">
      <summary>Simular oferta</summary>
      <Field label="Preço ofertado por peça (R$)" inputMode="decimal" value={offer} maxLength={18}
        onChange={event => { event.stopPropagation(); setOffer(event.target.value); }}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
      <div aria-live="polite" aria-atomic="true">
        {sale ? <>
          <dl className="quote-offer-values">
            <div><dt>Lucro estimado por peça</dt><dd>{money(sale.unitProfit)}</dd></div>
            {hourlyProfit !== null && <div><dt>Lucro por hora de impressão</dt><dd>{money(hourlyProfit)}/h</dd></div>}
            {sale.revenue > 0 && <div><dt>Margem da oferta</dt><dd>{decimal(sale.margin)}%</dd></div>}
          </dl>
          <p className={sale.meetsMargin ? 'quote-margin' : 'quote-below-margin'}>{sale.meetsMargin
            ? `Mantém pelo menos ${marginLabel}.`
            : sale.profit < -1e-9 ? 'Esta oferta dá prejuízo estimado.' : `A oferta fica abaixo de ${marginLabel}.`}</p>
        </> : typedPrice && <p className="quote-below-margin">Informe um valor com até duas casas decimais, como 29,90.</p>}
      </div>
      {sale && <div className="row">
        <CopyQuote name={quoteName} units={input.units} unitPrice={offerPrice} safety={quoteCopySafety(sale)} label="Copiar orçamento da oferta"
          onMissingName={onMissingName} />
      </div>}
    </details>
    <details className="quote-options" onToggle={event => setCompare(event.currentTarget.open)}>
      <summary>Comparar canais</summary>
      {compare && <>
        <p>Lucro estimado com o mesmo preço final de <strong>{money(comparisonPrice)}</strong> por peça.</p>
        <div className="quote-comparison">
          <ChannelComparison rate={direct} input={input} result={result} unitPrice={comparisonPrice} />
          {shop
            ? <ChannelComparison rate={shop} input={input} result={result} unitPrice={comparisonPrice} />
            : <section><h3>Nuvemshop</h3><p>{shopError}</p></section>}
        </div>
      </>}
    </details>
  </>;
}

function ChannelComparison({ rate, input, result, unitPrice }: {
  rate: Rate; input: PricingInput; result: PricingResult; unitPrice: number;
}) {
  const profit = evaluateSale(unitPrice, input.units, result.cost, rate, result.minimumMargin).unitProfit;
  let ideal: number | undefined;
  try {
    ideal = calculateQuote({ ...input, fee: rate.fee, fixed: rate.fixed }, result.minimumMargin).unitSale;
  } catch {
    // A target can be infeasible in one channel while a sale at the offered price can still be evaluated.
  }
  return <section>
    <h3>{rate.name}</h3>
    <dl>
      <div><dt>Preço ideal</dt><dd>{ideal === undefined ? 'Meta inviável' : money(ideal)}</dd></div>
      <div><dt>Lucro no mesmo preço</dt><dd>{money(profit)}</dd></div>
    </dl>
    {!rate.confirmed && <Tag>Taxas não confirmadas</Tag>}
  </section>;
}
