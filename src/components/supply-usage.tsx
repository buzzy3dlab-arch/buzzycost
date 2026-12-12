import { X } from 'lucide-react';
import type { Supply, SupplyUsage } from '../data';
import { money } from '../format';
import { latestSupplyPurchase, maxSuppliesPerQuote, maxSupplyQuantity, supplyBases, supplyBasesLabels,
  supplySnapshot, supplyUnitMoney, totalSupplyCost } from '../supplies';
import { Button } from './ui/button';
import { Numeric, Select } from './ui/form';

const bases = supplyBases.map(id => ({ id, name: supplyBasesLabels[id] }));

export function SupplyUsageFields({ supplies, uses, units, onChange, openSupplies }: {
  supplies: Supply[]; uses: SupplyUsage[]; units: number; onChange: (uses: SupplyUsage[]) => void; openSupplies?: () => void;
}) {
  const available = supplies.flatMap(supply => {
    const purchase = latestSupplyPurchase(supply);
    return !supply.archived && !supply.filamentType && purchase ? [supplySnapshot(supply, purchase)] : [];
  });
  const remaining = available.filter(item => !uses.some(use => use.supplyId === item.supplyId));
  const quoteUnits = Number.isSafeInteger(units) && units > 0 ? units : 0;

  function update(id: string, changes: Partial<SupplyUsage>) {
    onChange(uses.map(use => use.supplyId === id ? { ...use, ...changes } : use));
  }

  return <details className="quote-options supply-usage">
    <summary>Insumos{uses.length > 0 && ` · ${money(totalSupplyCost(uses, quoteUnits))} no lote`}</summary>
    <div className="supply-usage-fields">
      {remaining.length > 0 && uses.length < maxSuppliesPerQuote && <Select label="Adicionar insumo" value=""
        options={[{ id: '', name: 'Selecione um insumo' }, ...remaining.map(item => ({ id: item.supplyId, name: item.name }))]}
        onChange={event => {
          const item = remaining.find(candidate => candidate.supplyId === event.target.value);
          if (item) onChange([...uses, item]);
        }} />}
      {!available.length && !uses.length && <p>Cadastre uma compra para usar o custo do insumo na cotação.</p>}
      {uses.map(use => {
        const current = available.find(item => item.supplyId === use.supplyId);
        const updated = current && (current.name !== use.name || current.unitCost !== use.unitCost);
        return <fieldset className="supply-usage-item" key={use.supplyId}>
          <legend>{use.name}</legend>
          <div className="fields">
            <Numeric label="Quantidade usada" name={`supply-${use.supplyId}`} value={use.quantity || ''} step={1}
              min={1} max={maxSupplyQuantity} onChange={event => update(use.supplyId, { quantity: Number(event.target.value) })} />
            <Select label="Aplicar quantidade" options={bases} value={use.basis}
              onChange={event => update(use.supplyId, { basis: event.target.value as SupplyUsage['basis'] })} />
          </div>
          <small>{supplyUnitMoney(use.unitCost)} por unidade comprada · {money(totalSupplyCost([use], quoteUnits))} no lote</small>
          <div className="row">
            {updated && <Button size="small" onClick={() => update(use.supplyId, { unitCost: current.unitCost, name: current.name })}>
              Usar custo da última compra
            </Button>}
            <Button size="small" aria-label={`Remover insumo ${use.name}`} onClick={() =>
              onChange(uses.filter(item => item.supplyId !== use.supplyId))}><X aria-hidden="true" /> Remover</Button>
          </div>
        </fieldset>;
      })}
      {openSupplies && <Button size="small" onClick={openSupplies}>Gerenciar insumos</Button>}
    </div>
  </details>;
}
