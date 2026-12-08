'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { filamentNames, laborCost } from '../catalog';
import type { QuoteInputs } from '../data';
import { decimal, money } from '../format';
import type { PricingResult } from '../pricing';
import { emptyBasket, type Basket } from '../basket';

/** Pieces already added to a quote, the one being calculated, and `children` to send them when nothing is being calculated. */
export function BasketPieces({ basket, busy, onBasket, customer, current, children }: {
  basket: Basket; busy: boolean; onBasket: (basket: Basket) => void; customer: string;
  current: { name: string; revenue: number } | null; children: ReactNode;
}) {
  const count = basket.items.length + (current ? 1 : 0);
  return <div className="basket" aria-label="Peças do orçamento">
    <div className="basket-head">
      <h3>Orçamento com {count} {count === 1 ? 'peça' : 'peças'}</h3>
      <button type="button" className="link-button" disabled={busy}
        onClick={() => window.confirm('Tirar todas as peças já adicionadas?') && onBasket(emptyBasket(customer))}>Esvaziar</button>
    </div>
    <ol>{basket.items.map((item, index) => <li key={index}>
      <span>{item.units}× {item.name}</span><small>{money(Math.round(item.unitPrice * 100) * item.units / 100)}</small>
      <button type="button" className="basket-remove" aria-label={`Tirar ${item.name} do orçamento`} disabled={busy}
        onClick={() => onBasket({ ...basket, items: basket.items.filter((_, position) => position !== index) })}><X aria-hidden="true" /></button>
    </li>)}
    {current && <li className="basket-current"><span>+ esta cotação{current.name ? `: ${current.name}` : ''}</span>
      <small>{money(current.revenue)}</small></li>}</ol>
    <small className="basket-note">O canal e o pagamento escolhidos acima valem para o orçamento inteiro; a tarifa fixa entra uma vez.</small>
    {!current && children}
  </div>;
}

/** Every number of a quote, for the "Ver composição do preço" panel. */
export function QuoteDetails({ result: r, inputs, units }: { result: PricingResult; inputs: QuoteInputs; units: number }) {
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
