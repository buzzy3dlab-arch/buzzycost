import type { ChangeEvent } from 'react';
import { decimal, money } from '../format';
import { nuvemshopPlanNames, nuvemshopPlans, nuvemshopPlansUrl, nuvemshopRate, nuvemshopRatesUrl,
  type NuvemshopDays, type NuvemshopPayment, type NuvemshopPlan, type NuvemshopProfile } from '../nuvemshop';
import { Numeric, Select } from './ui/form';

type Props = {
  context?: 'cotação' | 'encomenda';
  profile: NuvemshopProfile;
  method: NuvemshopPayment;
  installment: string;
  externalPercent: string;
  externalFixed: string;
  externalConfirmed: boolean;
  onInput: (event: ChangeEvent<HTMLInputElement>) => void;
  onExternalConfirmed: (confirmed: boolean) => void;
  onMethod: (method: NuvemshopPayment) => void;
  onProfile: (profile: NuvemshopProfile) => void;
};

export const nuvemPagoMethods = [
  { id: 'card', name: 'Cartão de crédito' },
  { id: 'pix', name: 'Pix' },
  { id: 'boleto', name: 'Boleto' }
] satisfies { id: NuvemshopPayment; name: string }[];
const payments = [...nuvemPagoMethods, { id: 'external', name: 'Outro provedor de pagamento' }];
export const nuvemshopPaymentOptions = (plan: NuvemshopPlan) => plan === 'comeco' ? nuvemPagoMethods : payments;
export const nuvemshopPlanOptions = nuvemshopPlans.map(id => ({ id, name: nuvemshopPlanNames[id] }));
export const nuvemshopPayoutOptions = [30, 14, 2].map(days => ({ id: String(days), name: `${days} dias` }));

export function NuvemshopFees({ context = 'cotação', profile, method, installment, externalPercent, externalFixed,
  externalConfirmed, onInput, onExternalConfirmed, onMethod, onProfile }: Props) {
  const rate = nuvemshopRate(profile, method);
  return <div className="nuvemshop-fees">
    <p>Os ajustes abaixo valem para esta {context}. Altere o padrão em Canais de venda.</p>
    {method === 'card' && <Select label="Receber no cartão em" value={profile.days} options={nuvemshopPayoutOptions}
      onChange={event => onProfile({ ...profile, days: Number(event.target.value) as NuvemshopDays, confirmed: false })} />}
    <p>{method === 'external' ? 'Comissão da Nuvemshop' : 'Taxa base do Nuvem Pago'} <strong>{feeLabel(rate)}</strong> por pedido.
      {method === 'card' && <> Plano {nuvemshopPlanNames[profile.plan]}{profile.confirmed ? '.' : ' · confira o plano e o prazo.'}</>}
    </p>
    {method === 'external' && <>
      <div className="fields">
        <Numeric label="Taxa do provedor (%)" name="external-percent" value={externalPercent} onChange={onInput} max={99.99} step={0.01} />
        <Numeric label="Tarifa fixa do provedor (R$)" name="external-fixed" value={externalFixed} onChange={onInput} step={0.01} />
      </div>
      <label className="check"><input type="checkbox" checked={externalConfirmed}
        onChange={event => onExternalConfirmed(event.target.checked)} /> Conferi as taxas do provedor e da loja</label>
    </>}
    <details className="quote-options">
      <summary>Plano da loja e taxas</summary>
      <div className="fields">
        <Select label="Plano Nuvemshop" value={profile.plan}
          options={nuvemshopPlanOptions}
          onChange={event => {
            const plan = event.target.value as NuvemshopPlan;
            if (plan === 'comeco' && method === 'external') onMethod('card');
            onProfile({ ...profile, plan, confirmed: false });
          }} />
        {method === 'card' && <Numeric label="Taxa extra do parcelamento (%)" name="installment" value={installment}
          onChange={onInput} max={99.99} step={0.01} required={false} />}
      </div>
      {method === 'card' && <p>Preencha a taxa extra só se a loja assumir o custo do parcelamento sem juros.</p>}
      {method === 'card' &&
        <label className="check">
          <input type="checkbox" checked={profile.confirmed}
            onChange={event => onProfile({ ...profile, confirmed: event.target.checked })} />
          Conferi as taxas de cartão no painel da loja
        </label>}
      <p>O saque do Nuvem Pago custa {money(0.99)} por transferência. Para ratear esse custo, use Outros custos do lote.</p>
      <p className="row">
        <a href={nuvemshopRatesUrl} target="_blank" rel="noreferrer">Taxas do Nuvem Pago</a>
        <a href={nuvemshopPlansUrl} target="_blank" rel="noreferrer">Planos da Nuvemshop</a>
      </p>
    </details>
  </div>;
}

export function feeLabel({ fee, fixed, taxRate }: { fee: number; fixed: number; taxRate?: number }) {
  const label = [fee ? `${decimal(fee)}%` : '', fixed ? money(fixed) : ''].filter(Boolean).join(' + ') || money(0);
  return taxRate ? `${label} (inclui ${decimal(taxRate)}% de imposto)` : label;
}
