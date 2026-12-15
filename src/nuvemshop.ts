export const nuvemshopPlans = ['comeco', 'essencial', 'impulso', 'escala'] as const;
export type NuvemshopPlan = typeof nuvemshopPlans[number];
export type NuvemshopDays = 30 | 14 | 2;
export type NuvemshopPayment = 'card' | 'pix' | 'boleto' | 'external';
export type NuvemshopProfile = { plan: NuvemshopPlan; days: NuvemshopDays; confirmed: boolean };

export const defaultNuvemshop: NuvemshopProfile = { plan: 'comeco', days: 30, confirmed: false };

export const nuvemshopPlanNames: Record<NuvemshopPlan, string> = {
  comeco: 'Começo',
  essencial: 'Essencial',
  impulso: 'Impulso',
  escala: 'Escala'
};

export const nuvemshopRatesUrl = 'https://atendimento.nuvemshop.com.br/pt_BR/minha-conta-nuvem-pago/quais-sao-as-taxas-e-tarifas-do-nuvem-pago';
export const nuvemshopPlansUrl = 'https://www.nuvemshop.com.br/planos-e-precos';

// Public Nuvemshop Brasil rates checked on 2026-11-30.
// Card installment costs borne by the merchant are separate.
const cardRates: Record<NuvemshopPlan, Record<NuvemshopDays, number>> = {
  comeco: { 30: 4.69, 14: 5.19, 2: 5.69 },
  essencial: { 30: 4.19, 14: 4.69, 2: 5.19 },
  impulso: { 30: 3.69, 14: 4.19, 2: 4.69 },
  escala: { 30: 3.29, 14: 3.69, 2: 3.99 }
};

const outsideNuvemPago: Record<Exclude<NuvemshopPlan, 'comeco'>, number> = {
  essencial: 2, impulso: 1, escala: 0.7
};

export function nuvemshopRate(profile: NuvemshopProfile, method: NuvemshopPayment, extra = 0, externalFixed = 0) {
  if (method === 'pix') return { name: 'Nuvemshop · Pix', fee: 0.99, fixed: 0, confirmed: true };
  if (method === 'boleto') return { name: 'Nuvemshop · Boleto', fee: 0, fixed: 2.39, confirmed: true };

  const external = method === 'external';
  if (external && profile.plan === 'comeco') {
    throw new Error('O plano Começo usa Nuvem Pago. Selecione Pix, cartão ou boleto.');
  }
  const base = external && profile.plan !== 'comeco'
    ? outsideNuvemPago[profile.plan] : cardRates[profile.plan][profile.days];
  const fee = Math.round((base + extra) * 100) / 100;
  const fixed = external ? externalFixed : 0.35;
  if (!Number.isFinite(extra) || extra < 0 || fee >= 100 || !Number.isFinite(fixed) || fixed < 0) {
    throw new Error('Confira os valores de taxa do pagamento.');
  }
  return {
    name: external ? 'Nuvemshop · Outro pagamento' : 'Nuvemshop · Cartão',
    fee, fixed, confirmed: profile.confirmed
  };
}
