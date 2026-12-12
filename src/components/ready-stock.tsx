'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Data, Product, StockRun, Supply } from '../data';
import { displayDate, today } from '../format';
import { countReadyStock, maxSupplyStock, NO_FILAMENT, planFilamentGrams, planMainRoll, productNeeds, readyStock, rollChoices, supplyStock, supplyUnit } from '../supplies';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { Numeric, Select, Submit, submitData } from './ui/form';

const productPlan = (product?: Product) => product?.inputs ? { units: product.units, inputs: product.inputs } : undefined;

/** Roll of the main color for a catalog piece and what printing `units` of it takes from stock. */
export function useMainRoll(product: Product | undefined, supplies: readonly Supply[]) {
  const [roll, setRoll] = useState(() => planMainRoll(productPlan(product), supplies)?.id ?? NO_FILAMENT);
  const choices = rollChoices(supplies, product?.inputs?.filament?.type);
  const colors = product?.inputs?.materials.filter(material => material.grams + material.purge > 0).length ?? 0;
  const prints = planFilamentGrams(productPlan(product), 1) > 0 && choices.sameType.length + choices.others.length > 0;
  return { roll, setRoll, select: prints ? <Select label={colors > 1 ? 'Filamento da cor principal' : 'Filamento usado'} name="filamentId"
    value={roll} onChange={event => setRoll(event.target.value)}
    options={[...[...choices.sameType, ...choices.others].map(item => ({ id: item.id, name: `${item.name} · ${supplyStock(item).quantity} g` })),
      { id: NO_FILAMENT, name: 'Não descontar filamento' }]} /> : null };
}

/** What a print takes out of each supply and what is left. */
export function NeedsPreview({ needs, supplies }: { needs: Map<string, number>; supplies: readonly Supply[] }) {
  if (!needs.size) return null;
  return <ul className="needs-preview" aria-live="polite">{[...needs].map(([supplyId, need]) => {
    const supply = supplies.find(item => item.id === supplyId);
    if (!supply) return null;
    const unit = supplyUnit(supply);
    const left = supplyStock(supply).quantity - need;
    return <li key={supplyId}>{supply.name}: −{need} {unit}
      <span className={left < 0 ? 'order-profit-loss' : undefined}> · {left < 0 ? `faltam ${-left}` : `ficam ${left}`} {unit}</span></li>;
  })}</ul>;
}

/** Keeps physical counts and new production separate in the ready stock. */
export function ReadyStockDialog({ product, data, busy, save, onClose }: {
  product: Product; data: Data; busy: boolean; save: Save; onClose: () => void;
}) {
  const [mode, setMode] = useState<'count' | 'production'>('count');
  const [counted, setCounted] = useState('');
  const [units, setUnits] = useState(String(product.units));
  const { roll, select } = useMainRoll(product, data.supplies);
  const [error, setError] = useState('');
  const [runError, setRunError] = useState('');
  const ready = readyStock(data, product.id);
  const runs = (data.stockRuns ?? []).filter(run => run.productId === product.id).slice(-5).reverse();
  const counts = (data.readyStockCounts ?? []).filter(count => count.productId === product.id).slice(-5).reverse();
  const quantity = Number(units);
  const valid = Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 1e6;

  async function saveCount() {
    if (busy) return;
    const available = Number(counted);
    if (!counted || !Number.isSafeInteger(available) || available < 0 || available > maxSupplyStock) {
      setError('Informe a quantidade de peças disponíveis, inclusive zero.');
      return;
    }
    setError('');
    if (await save(countReadyStock(data, product.id, available, today(), crypto.randomUUID()),
      `Contagem salva. ${available === 1 ? '1 peça disponível' : `${available} peças disponíveis`} para pronta-entrega.`)) onClose();
    else setError('Não foi possível salvar a contagem.');
  }

  async function register() {
    if (busy || !valid) return;
    const run: StockRun = { id: crypto.randomUUID(), productId: product.id, name: product.name, units: quantity, date: today(),
      ...(roll ? { filamentId: roll } : {}) };
    setError('');
    if (await save({ ...data, stockRuns: [...(data.stockRuns ?? []), run] },
      `${quantity === 1 ? '1 peça pronta' : `${quantity} peças prontas`} no estoque.`)) onClose();
    else setError('Não foi possível salvar. Tente novamente.');
  }

  return <CatalogDialog title={`Peças prontas · ${product.name}`} onClose={onClose}>
    <p className="ready-count"><strong>{ready}</strong> {ready === 1 ? 'peça disponível' : 'peças disponíveis'} para pronta-entrega</p>
    <div className="ready-modes" role="group" aria-label="Movimento de peças prontas">
      <Button variant={mode === 'count' ? 'primary' : 'secondary'} aria-pressed={mode === 'count'} disabled={busy}
        onClick={() => { setError(''); setMode('count'); }}>Conferir estoque</Button>
      <Button variant={mode === 'production' ? 'primary' : 'secondary'} aria-pressed={mode === 'production'} disabled={busy}
        onClick={() => { setError(''); setMode('production'); }}>Registrar produção</Button>
    </div>
    {mode === 'count' ? <form key="count" className="ready-form" onSubmit={submitData(saveCount)}>
      <p>Informe o total de peças prontas que você tem para vender, deixando de fora as já reservadas.
        A contagem só ajusta o saldo de peças.</p>
      <Numeric label="Quantidade disponível para vender" name="counted" value={counted} max={maxSupplyStock} step={1}
        onChange={event => setCounted(event.target.value)} />
      {error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Salvar contagem</Submit>
    </form> : <form key="production" className="ready-form" onSubmit={submitData(register)}>
        <p>Registre um novo lote impresso. O sistema acrescenta as peças e desconta o filamento e os insumos usados.</p>
        <Numeric label="Quantas peças ficaram prontas?" name="units" value={units} min={1} max={1e6} step={1}
          onChange={event => setUnits(event.target.value)} />
        {select}
        {valid && <NeedsPreview needs={productNeeds(product.id, quantity, data.products, data.supplies, roll)} supplies={data.supplies} />}
        {!product.inputs && <p>Esta peça não tem os dados da impressão. Recalcule para descontar os insumos.</p>}
        {error && <p className="status error" role="alert">{error}</p>}
        <Submit busy={busy}>Registrar peças prontas</Submit>
      </form>}
    {counts.length > 0 && <div className="ready-runs">
      <h3>Contagens recentes</h3>
      <ul>{counts.map(count => <li key={count.id}>
        <span>{displayDate(count.date)} · de {count.previousQuantity} para {count.quantity} un.</span>
      </li>)}</ul>
    </div>}
    {runs.length > 0 && <div className="ready-runs">
      <h3>Produções recentes</h3>
      <ul>{runs.map(run => <li key={run.id}>
        <span>{displayDate(run.date)} · {run.units} {run.units === 1 ? 'peça' : 'peças'}</span>
        <Button size="small" aria-label={`Excluir produção de ${displayDate(run.date)}`} disabled={busy} onClick={() => {
          if (run.units > ready) {
            setRunError(ready > 0
              ? `Só ${ready === 1 ? 'resta 1 peça' : `restam ${ready} peças`} no estoque: as outras desta produção já foram usadas em encomendas ou vendas. Faça uma contagem se o número estiver errado.`
              : 'As peças desta produção já foram usadas em encomendas ou vendas. Faça uma contagem se o número estiver errado.');
            return;
          }
          setRunError('');
          void save({ ...data, stockRuns: (data.stockRuns ?? []).filter(item => item.id !== run.id) },
            'Produção excluída. As peças saíram do estoque de prontas e os insumos voltaram.', undefined, { undoable: true });
        }}><Trash2 aria-hidden="true" /></Button>
      </li>)}</ul>
      {runError && <p className="status error" role="alert">{runError}</p>}
    </div>}
  </CatalogDialog>;
}
