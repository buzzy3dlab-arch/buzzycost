'use client';

import { useEffect, useRef, useState } from 'react';
import { applyCatalogCostEdit, reviewCatalogCostEdit } from '../catalog-review';
import type { Data, Product, QuoteInputs, SupplyUsage } from '../data';
import { decimal, money } from '../format';
import { CatalogDialog } from './catalog-dialog';
import { SupplyUsageFields } from './supply-usage';
import { Button } from './ui/button';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

const costFields = [
  { key: 'labor', label: 'Mão de obra do lote (R$)', max: 1e12 },
  { key: 'extras', label: 'Outros custos do lote (R$)', max: 1e12 },
  { key: 'packaging', label: 'Embalagem por peça (R$)', max: 1e12 },
  { key: 'finishing', label: 'Acabamento por peça (R$)', max: 1e12 },
  { key: 'waste', label: 'Reserva de impressão (%)', max: 100 }
] as const;
type CostKey = typeof costFields[number]['key'];
const priceOptions = [
  { id: 'keep', name: 'Manter preço salvo' },
  { id: 'suggested', name: 'Usar preço sugerido' }
];

export function CatalogEditor({ product, data, busy, reload, onClose, onSave, onSaved, onRecalculate }: {
  product: Product; data: Data; busy: boolean; reload?: () => void; onClose: () => void;
  onSave: (product: Product) => Promise<boolean>; onSaved: (name: string) => void;
  onRecalculate: (product: Product) => boolean;
}) {
  const [draftName, setName] = useState<string | null>(null);
  const [draftDescription, setDescription] = useState<string | null>(null);
  const [costEdits, setCostEdits] = useState<Partial<Record<CostKey, string>>>({});
  const [supplyEdits, setSupplyEdits] = useState<SupplyUsage[] | null>(null);
  const [useSuggested, setUseSuggested] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const saved = product.inputs;
  const name = (draftName ?? product.name).trim();
  const description = (draftDescription ?? product.description ?? '').trim();
  const supplies = supplyEdits ?? saved?.supplies ?? [];
  const costs = Object.fromEntries(costFields.map(({ key }) => [
    key, Number(costEdits[key] ?? saved?.[key] ?? 0)
  ])) as Record<CostKey, number>;
  const changedCosts = Boolean(saved && (
    costFields.some(({ key }) => costs[key] !== (saved[key] ?? 0)) ||
    JSON.stringify(supplies) !== JSON.stringify(saved.supplies ?? [])
  ));
  const inputs: QuoteInputs | undefined = saved && { ...saved, ...costs, supplies: supplies.length ? supplies : undefined };
  const review = inputs ? reviewCatalogCostEdit(product, data, inputs) : null;
  const updated = changedCosts && review ? applyCatalogCostEdit(product, review, useSuggested) : product;
  const changed = changedCosts || name !== product.name || description !== (product.description ?? '');
  const disabled = busy || saving || !name || !changed || !updated;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  return <CatalogDialog title="Editar peça" onClose={onClose}>
    <form className="catalog-rename-form" onSubmit={submitData(async (_data, form) => {
      if (disabled || !updated || sending.current) return;
      sending.current = true;
      setSaving(true);
      setFailed(false);
      try {
        const saved = await onSave({ ...updated, name, description: description || undefined });
        if (!form.isConnected) return;
        if (saved) onSaved(name);
        else setFailed(true);
      } finally {
        sending.current = false;
        if (form.isConnected) setSaving(false);
      }
    })}>
      <Field ref={input} label="Nome da peça" name="name" required maxLength={160} value={draftName ?? product.name}
        disabled={busy || saving} onChange={event => { setName(event.target.value); setFailed(false); }} />
      <label className="publication-caption">Descrição para clientes
        <textarea maxLength={500} rows={2} value={draftDescription ?? product.description ?? ''} disabled={busy || saving}
          onChange={event => { setDescription(event.target.value); setFailed(false); }} />
      </label>
      <section className="catalog-edit-costs" aria-label="Custos da peça">
        <h3>Custos da peça</h3>
        <p>Custo salvo {money(product.cost / product.units)} por peça · Taxas salvas {money(product.fees)} no lote</p>
        {saved && <fieldset disabled={busy || saving}>
          <SupplyUsageFields supplies={data.supplies} uses={supplies} units={product.units}
            onChange={uses => { setSupplyEdits(uses); setFailed(false); }} />
          <div className="fields catalog-edit-cost-fields">
            {costFields.map(({ key, label, max }) => <Numeric key={key} label={label} name={key} max={max}
              value={costEdits[key] ?? saved[key] ?? 0} required={false}
              onChange={event => { setCostEdits(prior => ({ ...prior, [key]: event.target.value })); setFailed(false); }} />)}
          </div>
        </fieldset>}
        {review?.kind === 'blocked' && <p className="order-profit-notice">{review.reason}</p>}
        {(!saved || review?.kind === 'blocked') && <>
          {!saved && <p>Complete o peso e o tempo da impressão para poder revisar os custos desta peça.</p>}
          <Button onClick={() => {
            const piece = { ...product, name: name || product.name, inputs };
            if (onRecalculate(piece)) onClose();
          }} disabled={busy || saving}>Abrir na Calculadora</Button>
        </>}
        {changedCosts && review?.kind === 'ready' && <div className="proposal-price-preview catalog-edit-preview">
          <p>Custo atualizado por peça <strong>{money(review.result.unitCost)}</strong></p>
          <p>Preço salvo {money(product.price)} · Preço sugerido <strong>{money(review.result.unitSale)}</strong></p>
          <Select label="Preço ao salvar" options={priceOptions} value={useSuggested ? 'suggested' : 'keep'}
            onChange={event => setUseSuggested(event.target.value === 'suggested')} disabled={busy || saving} />
          {useSuggested ? <p>Margem no preço sugerido <strong>{decimal(review.result.margin)}%</strong></p> : <>
            <p>Margem mantendo o preço <strong>{decimal(review.savedSale.margin)}%</strong></p>
            {review.savedSale.profit < -1e-9
              ? <p className="order-profit-loss">O preço salvo daria prejuízo. Use o preço sugerido para salvar os custos.</p>
              : !review.savedSale.meetsMargin && <p className="order-profit-notice">O preço salvo fica abaixo da margem mínima.</p>}
          </>}
        </div>}
      </section>
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : failed && <p className="status error" role="alert">Não foi possível salvar a peça. Tente novamente.</p>}
      <Submit busy={disabled}>{saving ? 'Salvando…' : 'Salvar peça'}</Submit>
    </form>
  </CatalogDialog>;
}
