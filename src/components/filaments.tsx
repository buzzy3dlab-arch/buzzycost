'use client';

import { useState } from 'react';
import { Archive, History, Pencil, Plus, Scale, ShoppingCart, Trash2 } from 'lucide-react';
import { filamentNames, filamentTypes, type FilamentType } from '../catalog';
import type { Supply } from '../data';
import { displayDate, money, today } from '../format';
import { DEFAULT_FILAMENT_MINIMUM, DEFAULT_ROLL_WEIGHT, DEFAULT_SPOOL_WEIGHT, filamentOnRolls, fixPurchase, latestSupplyPurchase, sameFilament,
  purchaseAsRolls, rollChoices, rollInUse,
  rollLevel, rollWeight, supplyForecast, supplyPurchaseUnitCost, supplyRunningLow, supplyStock } from '../supplies';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

const grams = new Intl.NumberFormat('pt-BR').format;
const rollsFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format;
const spoolHelp = 'Carretel de plástico costuma pesar de 180 a 250 g; de papelão, cerca de 140 g. ' +
  'Se tiver um carretel vazio da mesma marca, pese-o e use esse valor.';

const colorWords: [RegExp, string][] = [
  [/preto|black/, '#1d1d1d'], [/branco|white/, '#f2f2f2'], [/cinza|grafite|gray|grey/, '#8a8a8a'], [/prata|silver/, '#c0c0c0'],
  [/vermelh|red/, '#d62f2f'], [/azul|blue/, '#2f6bd6'], [/verde|green/, '#2fa55a'], [/amarel|yellow/, '#f2c81d'],
  [/laranja|orange/, '#ff7a24'], [/rosa|pink/, '#ef6fae'], [/roxo|lilás|lilas|violeta|purple/, '#8a4fd1'],
  [/marrom|madeira|wood|brown/, '#8a5a35'], [/bege|pele|nude/, '#e3c9a4'], [/dourad|ouro|gold/, '#cfa73a'],
  [/transparente|natural|cristal|clear/, '#d9e6ea']
];
const colorChoices: [string, string][] = [
  ['Preto', '#1d1d1d'], ['Branco', '#f2f2f2'], ['Cinza', '#8a8a8a'], ['Vermelho', '#d62f2f'], ['Azul', '#2f6bd6'],
  ['Verde', '#2fa55a'], ['Amarelo', '#f2c81d'], ['Laranja', '#ff7a24'], ['Rosa', '#ef6fae'], ['Roxo', '#8a4fd1'],
  ['Marrom', '#8a5a35'], ['Bege', '#e3c9a4'], ['Transparente', '#d9e6ea']
];
function guessColor(name: string) {
  const key = name.toLowerCase();
  return colorWords.find(([pattern]) => pattern.test(key))?.[1];
}

export type FilamentValues = { item: Supply; message: string };
/** What was typed in Novo filamento, carried to the purchase of the color that already exists. */
export type BuySeed = { rolls: string; weight: string; price: string; date: string };

export function RollCard({ supply, busy, reserved = 0, forecast = null, onWeigh, onBuy, onEdit, onHistory }: {
  supply: Supply; busy: boolean; reserved?: number; forecast?: ReturnType<typeof supplyForecast>;
  onWeigh: () => void; onBuy: () => void; onEdit: () => void; onHistory: () => void;
}) {
  const level = rollLevel(supply);
  const stock = supplyStock(supply);
  const latest = latestSupplyPurchase(supply);
  const low = supplyRunningLow(supply);
  const size = rollWeight(supply);
  const usedSince = stock.count ? (supply.consumptions ?? []).slice(stock.count.consumptionCount ?? 0)
    .reduce((total, record) => total + record.quantity, 0) : 0;
  // Rolls registered after the weighing: what the stock holds beyond the weighed grams and the prints since.
  const boughtSince = stock.count ? Math.round(stock.quantity - stock.count.quantity + usedSince) : 0;
  const type = supply.filamentType ? filamentNames[supply.filamentType] : 'Filamento';
  const state = supply.archived ? <Tag neutral>Arquivado</Tag> : level.grams <= 0 ? <Tag>Vazio</Tag> : low && <Tag>Acabando</Tag>;
  return <article className="roll-card" data-low={low || undefined}>
    <div className="roll-head">
      <span className="roll-swatch" style={supply.color ? { background: supply.color } : undefined} data-empty={!supply.color || undefined}
        aria-hidden="true" />
      <div className="roll-title">
        <strong>{supply.name}</strong>
        <small>{type}{latest ? ` · ${money(supplyPurchaseUnitCost(latest) * 1000)}/kg` : ''} {state}</small>
      </div>
      <div className="roll-weight"><strong>{grams(level.grams)} g</strong>
        <small>{level.rolls > 1.05 ? `≈ ${rollsFormat(level.rolls)} rolos` : `de ${grams(size)} g`}</small></div>
    </div>
    <div className="roll-bar" role="meter" aria-label={`Quanto sobrou de ${supply.name}`} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(level.fill * 100)}><span style={{ width: `${level.fill * 100}%` }} /></div>
    <small className="roll-note">{stock.count
      ? `Pesado em ${displayDate(stock.count.date).slice(0, 5)}${boughtSince > 0 ? ` · +${grams(boughtSince)} g comprados depois` : ''}${
        usedSince > 0 ? ` · ${grams(usedSince)} g impressos depois` : ''}`
      : 'Ainda não pesado · saldo estimado'}</small>
    {!supply.archived && <StockPace unit="g" stock={stock.quantity} reserved={reserved} forecast={forecast} />}
    <div className="roll-actions">
      <Button size="small" disabled={busy} onClick={onWeigh}><Scale aria-hidden="true" /> Pesar</Button>
      <Button size="small" disabled={busy} onClick={onBuy}><ShoppingCart aria-hidden="true" /> Comprar</Button>
      <Button size="small" disabled={busy} aria-label={`Editar ${supply.name}`} title="Editar" onClick={onEdit}><Pencil aria-hidden="true" /></Button>
      <Button size="small" aria-label={`Histórico de ${supply.name}`} title="Histórico" onClick={onHistory}><History aria-hidden="true" /></Button>
    </div>
  </article>;
}

export function CardTools({ name, busy, onEdit, onHistory }: { name: string; busy: boolean; onEdit: () => void; onHistory: () => void }) {
  return <div className="card-tools">
    <Button size="small" disabled={busy} aria-label={`Editar ${name}`} title="Editar" onClick={onEdit}><Pencil aria-hidden="true" /></Button>
    <Button size="small" aria-label={`Histórico de ${name}`} title="Histórico" onClick={onHistory}><History aria-hidden="true" /></Button>
  </div>;
}

function StaleNotice({ reload }: { reload: () => void }) {
  return <div className="row">
    <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
  </div>;
}

export function FilamentForm({ supply, existing = [], busy, reload, onSave, onClose, onArchive, onDelete, onUseExisting }: {
  supply?: Supply; existing?: readonly Supply[]; busy: boolean; reload?: () => void; onSave: (values: FilamentValues) => Promise<string>;
  onClose: () => void; onArchive?: () => void; onDelete?: () => void;
  onUseExisting?: (supply: Supply, mode: 'buy' | 'count', seed: BuySeed) => void;
}) {
  const [name, setName] = useState(supply?.name ?? '');
  const [type, setType] = useState<FilamentType>(supply?.filamentType ?? 'pla');
  const [color, setColor] = useState(supply?.color ?? '');
  const [opened, setOpened] = useState(false);
  const latest = supply && latestSupplyPurchase(supply);
  const [bought] = useState(() => latest ? purchaseAsRolls(latest, rollWeight(supply!)) : undefined);
  const [full, setFull] = useState(String(bought?.weight ?? (supply ? rollWeight(supply) : DEFAULT_ROLL_WEIGHT)));
  const [spool, setSpool] = useState(String(supply?.spoolWeight ?? DEFAULT_SPOOL_WEIGHT));
  const [scales, setScales] = useState(['']);
  const [sealedToo, setSealedToo] = useState('');
  const [rolls, setRolls] = useState(String(bought?.rolls ?? 1));
  const [price, setPrice] = useState(bought ? String(bought.price) : '');
  const [minimum, setMinimum] = useState(String(supply?.minimum ?? ''));
  const [date, setDate] = useState(latest?.date ?? today());
  const [error, setError] = useState('');
  const fullWeight = Number(full);
  const weighed = filamentOnRolls(scales.map(Number), Number(spool) || 0, fullWeight > 0 ? fullWeight : Infinity);
  const left = scales.every(value => value !== '') ? weighed.total : null;
  const sealed = Math.max(0, Math.round(Number(sealedToo) || 0));
  const shownColor = color || guessColor(name) || '';
  // Bought more of a color already registered: the purchase belongs on that filament, not on a second card.
  const match = !supply && name.trim().length > 1 ? sameFilament(existing, name, type) : null;

  async function submit() {
    if (busy) return;
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) return setError('Informe o nome do filamento.');
    if (!Number.isSafeInteger(fullWeight) || fullWeight < 1) return setError('Informe o peso de filamento de um rolo cheio.');
    const base: Supply = {
      ...(supply ?? { id: crypto.randomUUID(), purchases: [], minimum: DEFAULT_FILAMENT_MINIMUM }),
      name: trimmed, filamentType: type, color: shownColor || undefined, rollWeight: fullWeight, spoolWeight: Number(spool) || 0
    };
    let result: FilamentValues;
    if (supply) {
      let item: Supply = { ...base, minimum: minimum === '' ? undefined : Number(minimum) };
      const count = Number(rolls);
      if (latest && bought && (count !== bought.rolls || fullWeight !== bought.weight || Number(price) !== bought.price || date !== latest.date)) {
        if (!Number.isSafeInteger(count) || count < 1) return setError('Informe quantos rolos foram comprados.');
        item = fixPurchase(item, latest.id, { quantity: fullWeight * count, total: Number(price) * count, date });
      }
      result = { item, message: 'Filamento atualizado.' };
    } else if (opened) {
      if (left === null) return setError('Informe o peso de cada rolo aberto.');
      const empty = weighed.each.findIndex(value => value <= 0);
      if (empty >= 0) return setError(scales.length > 1 ? `O rolo ${empty + 1} pesou menos que o carretel vazio. Confira ou tire esse rolo.`
        : 'O peso na balança precisa ser maior que o carretel vazio.');
      const opens = scales.length;
      const total = left + sealed * fullWeight;
      result = { item: rollInUse(base, { bought: date, weighed: today(), fullWeight, price: Number(price), left: total, rolls: opens + sealed,
        note: `${opens === 1 ? 'Rolo aberto' : `${opens} rolos abertos`}: balança ${scales.map(value => grams(Number(value))).join(' + ')} g` +
          ` − carretel ${grams(Number(spool) || 0)} g${opens > 1 ? ' cada' : ''}${sealed ? ` + ${sealed} lacrado${sealed > 1 ? 's' : ''}` : ''}` }),
        message: `Filamento cadastrado com ${grams(total)} g${opens + sealed > 1 ? ` em ${opens + sealed} rolos` : ''}.` };
    } else {
      const count = Number(rolls);
      result = { item: { ...base, purchases: [{ id: crypto.randomUUID(), date, quantity: fullWeight * count,
        total: Math.round(Number(price) * count * 100) / 100 }] },
        message: `Filamento cadastrado com ${count === 1 ? '1 rolo' : `${count} rolos`}.` };
    }
    setError('');
    const message = await onSave(result);
    if (message) setError(message);
    else onClose();
  }

  return <CatalogDialog title={supply ? 'Editar filamento' : 'Novo filamento'} onClose={onClose}>
    <form className="filament-form" onSubmit={submitData(submit)}>
      <Field label="Nome" name="name" maxLength={160} required value={name} onChange={event => setName(event.target.value)}
        placeholder="Ex.: PLA Preto Voolt" autoComplete="off" />
      {match && <div className="filament-match" role="status">
        <p><strong>{match.exact ? 'Esta cor já está cadastrada:' : 'Parece uma cor que você já tem:'}</strong>{' '}
          {match.supply.name} · {grams(Math.max(0, supplyStock(match.supply).quantity))} g{match.supply.archived ? ' · arquivado' : ''}</p>
        <p>{opened
          ? 'Para um rolo aberto dessa cor, pese no filamento que já existe: o saldo dele é atualizado.'
          : 'Comprou mais rolos dela? Registre a compra no filamento que já existe: o saldo e o custo por kg são atualizados nele.'}
          {!match.exact && ' Se for outra marca ou outro tom, pode cadastrar separado.'}</p>
        {onUseExisting && <Button size="small" variant="primary" disabled={busy}
          onClick={() => onUseExisting(match.supply, opened ? 'count' : 'buy', { rolls, weight: full, price, date })}>
          {opened ? <Scale aria-hidden="true" /> : <ShoppingCart aria-hidden="true" />}
          {opened ? `Pesar ${match.supply.name}` : `Registrar compra em ${match.supply.name}`}</Button>}
      </div>}
      <Select label="Tipo" name="filamentType" value={type} onChange={event => setType(event.target.value as FilamentType)}
        options={filamentTypes.map(id => ({ id, name: filamentNames[id] }))} />
      <fieldset className="color-choices">
        <legend>Cor {shownColor && <span className="roll-swatch small" style={{ background: shownColor }} aria-hidden="true" />}</legend>
        {colorChoices.map(([label, value]) => <button key={value} type="button" className="color-chip" style={{ background: value }}
          aria-label={label} title={label} aria-pressed={shownColor.toLowerCase() === value} onClick={() => setColor(value)} />)}
        <label className="color-chip color-other" title="Outra cor">
          <span className="sr-only">Outra cor</span>
          <input type="color" value={shownColor || '#808080'} onChange={event => setColor(event.target.value)} />
        </label>
      </fieldset>
      {!supply && <fieldset className="roll-state">
        <legend>Como está o rolo?</legend>
        <label><input type="radio" name="state" checked={!opened} onChange={() => setOpened(false)} />
          <span><strong>Lacrado</strong><small>Cheio, como veio</small></span></label>
        <label><input type="radio" name="state" checked={opened} onChange={() => setOpened(true)} />
          <span><strong>Já aberto</strong><small>Vou pesar na balança</small></span></label>
      </fieldset>}
      {supply && latest ? <fieldset className="purchase-fix">
        <legend>Última compra</legend>
        <div className="fields">
          <Numeric label="Valor de cada rolo (R$)" name="price" max={1e9} step={0.01} value={price} onChange={event => setPrice(event.target.value)} />
          <Numeric label="Filamento em cada rolo (g)" name="rollWeight" min={1} max={100_000} step={1} value={full}
            onChange={event => setFull(event.target.value)} />
          <Numeric label="Rolos" name="rolls" min={1} max={100} step={1} value={rolls} onChange={event => setRolls(event.target.value)} />
          <Field label="Data da compra" name="date" type="date" value={date} onChange={event => setDate(event.target.value)} max={today()} required />
        </div>
        {fullWeight > 0 && price !== '' && <p aria-live="polite">Custo por kg <strong>{money(Number(price) / fullWeight * 1000)}</strong></p>}
        <small>Corrija aqui se digitou o valor ou o peso errado. Para acertar quanto sobrou no rolo agora
          ({grams(supplyStock(supply).quantity)} g), use <strong>Pesar</strong> no cartão.
          {supply.purchases.length > 1 && ' Compras anteriores ficam no Histórico.'}</small>
      </fieldset> : <div className="fields">
        <Numeric label="Filamento no rolo cheio (g)" name="rollWeight" min={1} max={100_000} step={1} value={full}
          onChange={event => setFull(event.target.value)} />
        {!supply && <Numeric label="Valor de cada rolo (R$)" name="price" max={1e9} step={0.01} value={price}
          onChange={event => setPrice(event.target.value)} />}
        {!supply && !opened && <Numeric label="Rolos lacrados" name="rolls" min={1} max={100} step={1} value={rolls}
          onChange={event => setRolls(event.target.value)} />}
      </div>}
      {!supply && opened && <div className="scale-box">
        <Numeric label="Carretel vazio (g)" name="spool" max={5000} step={1} value={spool} onChange={event => setSpool(event.target.value)} />
        <small>Pese cada rolo inteiro, com o carretel. {spoolHelp}</small>
        <ScaleRolls scales={scales} onChange={setScales} each={weighed.each} />
        <Numeric label="Rolos lacrados desta cor (opcional)" name="sealedToo" max={100} step={1} value={sealedToo} required={false}
          onChange={event => setSealedToo(event.target.value)} />
        {left !== null && left > 0 && <p className="scale-result" aria-live="polite">
          {scales.length === 1 ? <>Sobraram <strong>{grams(left)} g</strong> no rolo aberto
            {fullWeight > 0 && <> ({Math.round(left / fullWeight * 100)}% do rolo)</>}</>
            : <>Sobraram <strong>{grams(left)} g</strong> nos {scales.length} rolos abertos</>}
          {sealed > 0 && <> + {sealed} lacrado{sealed > 1 ? 's' : ''} = <strong>{grams(left + sealed * fullWeight)} g</strong> no total</>}
        </p>}
      </div>}
      {supply && <div className="fields">
        <Numeric label="Carretel vazio (g)" name="spool" max={5000} step={1} value={spool} onChange={event => setSpool(event.target.value)} />
        <Numeric label="Avisar abaixo de (g)" name="minimum" max={1e9} step={1} value={minimum} required={false}
          onChange={event => setMinimum(event.target.value)} />
      </div>}
      {!supply && <Field label={opened ? 'Data da compra (aproximada)' : 'Data da compra'} name="date" type="date" value={date}
        onChange={event => setDate(event.target.value)} max={today()} required />}
      {!supply && <small>O custo por grama vem do valor pago pelo rolo cheio. O aviso de “acabando” começa abaixo de
        {' '}{grams(DEFAULT_FILAMENT_MINIMUM)} g e pode ser mudado em Editar.</small>}
      {reload ? <StaleNotice reload={reload} /> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>{supply ? 'Salvar filamento' : 'Cadastrar filamento'}</Submit>
    </form>
    {supply && <div className="danger-zone">
      <p>{supply.archived ? 'Reative para usar de novo nas encomendas.'
        : 'Arquive um filamento que acabou e não vai recomprar. O histórico continua salvo.'}</p>
      <div className="row">
        <Button size="small" disabled={busy} onClick={onArchive}><Archive aria-hidden="true" />
          {supply.archived ? 'Reativar filamento' : 'Arquivar filamento'}</Button>
        <Button size="small" className="danger" disabled={busy} onClick={onDelete}><Trash2 aria-hidden="true" /> Excluir filamento</Button>
      </div>
    </div>}
  </CatalogDialog>;
}

export function WeighForm({ supply, busy, reload, onSave, onClose }: {
  supply: Supply; busy: boolean; reload?: () => void; onClose: () => void;
  onSave: (grams: number, note: string, spoolWeight: number) => Promise<boolean>;
}) {
  const estimate = supplyStock(supply).quantity;
  const size = rollWeight(supply);
  const several = estimate > size * 1.05;
  const [scales, setScales] = useState<string[]>(() => Array.from({ length: several ? Math.min(20, Math.ceil(estimate / size)) : 1 }, () => ''));
  const [spool, setSpool] = useState(String(supply.spoolWeight ?? DEFAULT_SPOOL_WEIGHT));
  const [failed, setFailed] = useState(false);
  const spoolWeight = Number(spool) || 0;
  const weighed = filamentOnRolls(scales.map(Number), spoolWeight);
  const left = scales.every(value => value !== '') ? weighed.total : null;

  async function store(value: number, note: string) {
    if (busy) return;
    setFailed(false);
    if (await onSave(value, note, spoolWeight)) onClose();
    else setFailed(true);
  }

  return <CatalogDialog title={`Pesar · ${supply.name}`} onClose={onClose}>
    <p>Saldo estimado <strong>{grams(estimate)} g</strong></p>
    <form className="filament-form" onSubmit={submitData(async () => {
      if (left === null) return;
      await store(left, `Balança ${scales.map(value => grams(Number(value))).join(' + ')} g − carretel ${grams(spoolWeight)} g` +
        (scales.length > 1 ? ` cada (${scales.length} rolos)` : ''));
    })}>
      <Numeric label="Carretel vazio (g)" name="spool" max={5000} step={1} value={spool} onChange={event => setSpool(event.target.value)} />
      <small>Pese cada rolo desta cor, com o carretel. Um rolo que acabou não entra: tire o campo dele. {spoolHelp}</small>
      <ScaleRolls scales={scales} onChange={setScales} each={weighed.each} />
      {left !== null && <p className="scale-result" aria-live="polite">Filamento{scales.length > 1 ? ` nos ${scales.length} rolos` : ''} <strong>{grams(left)} g</strong> · ajuste de
        {' '}<strong>{left - estimate > 0 ? '+' : ''}{grams(left - estimate)} g</strong> no saldo</p>}
      {reload ? <StaleNotice reload={reload} /> : failed && <p className="status error" role="alert">Não foi possível salvar. Tente novamente.</p>}
      <div className="row">
        <Submit busy={busy || left === null}>Salvar peso</Submit>
        <Button disabled={busy} onClick={() => void store(0, scales.length > 1 ? 'Rolos acabaram' : 'Rolo acabou')}>
          {scales.length > 1 ? 'Acabaram todos' : 'O rolo acabou'}</Button>
      </div>
    </form>
  </CatalogDialog>;
}

/** One scale field per open roll of the same color, with what each holds after the empty spool. */
function ScaleRolls({ scales, onChange, each }: { scales: string[]; onChange: (scales: string[]) => void; each: number[] }) {
  const several = scales.length > 1;
  return <div className="scale-rolls">
    {scales.map((value, index) => <div key={index} className="scale-roll">
      <Numeric label={several ? `Rolo ${index + 1} na balança (g)` : 'Peso na balança (g)'} name={`scale-${index}`} min={0} max={100_000}
        step={1} value={value} onChange={event => onChange(scales.map((item, position) => position === index ? event.target.value : item))} />
      {value !== '' && <small className={each[index] > 0 ? undefined : 'scale-warning'}>
        {each[index] > 0 ? `${grams(each[index])} g de filamento` : 'Menos que o carretel vazio'}</small>}
      {several && <Button size="small" className="scale-remove" aria-label={`Tirar rolo ${index + 1}`}
        onClick={() => onChange(scales.filter((_, position) => position !== index))}><Trash2 aria-hidden="true" /></Button>}
    </div>)}
    {scales.length < 20 && <Button size="small" onClick={() => onChange([...scales, ''])}>
      <Plus aria-hidden="true" /> Outro rolo aberto desta cor</Button>}
  </div>;
}

/** Asks which roll a print takes filament from when there is more than one color of the type. */
export function RollPicker({ title, type, grams: need, supplies, onPick, onClose }: {
  title: string; type: string; grams?: number; supplies: readonly Supply[]; onPick: (rollId: string | null) => void; onClose: () => void;
}) {
  const { sameType, others } = rollChoices(supplies, type);
  const typeName = filamentNames[type as FilamentType] ?? 'deste tipo';
  const option = (roll: Supply) => {
    const left = supplyStock(roll).quantity;
    return <button key={roll.id} type="button" className="roll-option" onClick={() => onPick(roll.id)}>
      <span className="roll-swatch" style={roll.color ? { background: roll.color } : undefined} data-empty={!roll.color || undefined}
        aria-hidden="true" />
      <span className="roll-option-text"><strong>{roll.name}</strong>
        <small>{grams(left)} g em estoque{need && left < need ? ' · não dá para esta impressão' : ''}</small></span>
    </button>;
  };
  return <CatalogDialog title={title} onClose={onClose}>
    <p>{sameType.length > 1 ? `Você tem ${sameType.length} filamentos ${typeName}.` : 'Escolha o rolo desta impressão.'}
      {' '}Toque na cor que vai usar{need ? ` (cerca de ${grams(need)} g)` : ''} para descontar do rolo certo.</p>
    {sameType.length > 0 && <div className="roll-options">{sameType.map(option)}</div>}
    {others.length > 0 && (sameType.length ? <details className="roll-others"><summary>Outros tipos de filamento</summary>
      <div className="roll-options">{others.map(option)}</div></details> : <div className="roll-options">{others.map(option)}</div>)}
    <div className="row"><Button onClick={() => onPick(null)}>Não descontar filamento</Button></div>
  </CatalogDialog>;
}

/** Reserved for the queue and how long the stock lasts at the current pace. */
export function StockPace({ unit, stock, reserved, forecast }: {
  unit: string; stock: number; reserved: number; forecast: ReturnType<typeof supplyForecast>;
}) {
  const short = reserved - stock;
  const parts = [reserved > 0 && `${grams(reserved)} ${unit} reservados para a fila`,
    short > 0 ? `faltam ${grams(short)} ${unit}`
      : forecast && (forecast.days === 0 ? 'não cobre a fila' : forecast.days <= 90 && `dura ~${forecast.days} ${forecast.days === 1 ? 'dia' : 'dias'}`)]
    .filter(Boolean);
  return parts.length ? <small className="stock-pace" data-soon={short > 0 || (forecast && forecast.days <= 7) || undefined}>{parts.join(' · ')}</small> : null;
}
