'use client';

import { Plus, X } from 'lucide-react';
import { filamentNames, filamentPresetPrices, filamentTypes, MAX_FILAMENT_PRICE_PER_KG, quoteFilament, type FilamentType } from '../catalog';
import type { QuoteInputs, Supply } from '../data';
import { money } from '../format';
import { rollQuotePrice, supplyStock } from '../supplies';

const grams = new Intl.NumberFormat('pt-BR').format;
import { Button } from './ui/button';
import { Numeric, Select } from './ui/form';

/** Field values of the colors of a print, keyed `grams-<row>`, `purge-<row>`, `roll-<row>` and `filamentPrice`. */
export type ColorFields = Record<string, string | undefined>;

/** Cost per kg of a registered roll: its last purchase, else the preset of its type. */
export const rollPrice = rollQuotePrice;

/** Rolls that can be chosen: the active ones and any already saved in `keep`. */
export function colorRolls(supplies: readonly Supply[], keep: readonly { supplyId?: string }[] = []) {
  // Same order as the Insumos screen: PLA, PETG, other, each by name, so a color is easy to find among many.
  const typeOrder = (supply: Supply) => filamentTypes.indexOf(supply.filamentType as FilamentType);
  return supplies.filter(supply => supply.filamentType && (!supply.archived || keep.some(item => item.supplyId === supply.id)))
    .sort((a, b) => typeOrder(a) - typeOrder(b) || a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true }));
}

/** Initial field values for saved materials, with `rows` as their row ids. */
export function colorFields(materials: readonly { grams: number; purge: number; supplyId?: string }[], rows: readonly string[]) {
  return Object.fromEntries(materials.flatMap((material, index) => [
    [`grams-${rows[index]}`, String(material.grams)], [`purge-${rows[index]}`, String(material.purge)],
    ...(material.supplyId ? [[`roll-${rows[index]}`, material.supplyId]] : [])
  ]));
}

const rollOf = (rolls: readonly Supply[], fields: ColorFields, row: string) => {
  const id = fields[`roll-${row}`];
  return id ? rolls.find(roll => roll.id === id) : undefined;
};

/** The filament and materials of a quote from the colors: each color with its roll, priced by that roll. */
export function colorInputs(rows: readonly string[], fields: ColorFields, rolls: readonly Supply[], type: FilamentType,
  defaultPrice?: QuoteInputs['filament']): Pick<QuoteInputs, 'filament' | 'materials'> {
  const main = rollOf(rolls, fields, rows[0]);
  const materials = rows.map((row, index) => {
    const roll = rollOf(rolls, fields, row);
    return { grams: Number(fields[`grams-${row}`] ?? 0), purge: Number(fields[`purge-${row}`] ?? 0),
      ...(roll ? { supplyId: roll.id } : {}), ...(index > 0 && roll ? { pricePerKg: rollPrice(roll) } : {}) };
  });
  const filament = main?.filamentType ? { type: main.filamentType, pricePerKg: rollPrice(main) }
    : defaultPrice && defaultPrice.type === type && type !== 'other' ? defaultPrice : quoteFilament(type, fields.filamentPrice ?? '');
  return { filament, materials };
}

/**
 * Weight and filament of each color of a print. The first color can be a registered roll or a generic type;
 * the others take a roll or the same filament as the first.
 */
export function FilamentColors({ rows, fields, rolls, type, onType, onField, onRows, firstLabel = 'Peso do lote (g)', hint = true }: {
  rows: string[]; fields: ColorFields; rolls: readonly Supply[]; type: FilamentType;
  onType: (type: FilamentType) => void; onField: (name: string, value: string | undefined) => void; onRows: (rows: string[]) => void;
  firstLabel?: string; hint?: boolean;
}) {
  const several = rows.length > 1;
  const label = (roll: Supply) => `${roll.name}${roll.archived ? ' (arquivado)' : ''} · ${grams(Math.max(0, Math.round(supplyStock(roll).quantity)))} g` +
    ` · ${money(rollPrice(roll))}/kg`;
  const main = rollOf(rolls, fields, rows[0]);
  const mainOptions = [...rolls.map(roll => ({ id: roll.id, name: label(roll) })),
    ...filamentTypes.map(id => ({ id: `type:${id}`, name: id === 'other' ? filamentNames[id]
      : `${filamentNames[id]}${rolls.length ? ' genérico' : ''} · R$ ${filamentPresetPrices[id]}/kg` }))];
  const colorOptions = [{ id: '', name: 'Mesmo filamento da cor 1' }, ...rolls.map(roll => ({ id: roll.id, name: label(roll) }))];
  const weight = (row: string) => ({ name: `grams-${row}`, value: fields[`grams-${row}`] ?? '',
    onChange: (event: { target: { value: string } }) => onField(`grams-${row}`, event.target.value) });

  function choose(row: string, value: string) {
    const roll = rolls.find(item => item.id === value);
    if (row === rows[0] && !roll && value.startsWith('type:')) onType(value.slice(5) as FilamentType);
    if (row === rows[0] && roll?.filamentType) onType(roll.filamentType);
    onField(`roll-${row}`, roll ? roll.id : undefined);
  }

  return <>
    <div className="fields quote-material">
      <Numeric label={several ? 'Peso da cor 1 (g)' : firstLabel} {...weight(rows[0])} />
      <Select label={several ? 'Filamento da cor 1' : 'Filamento'} value={main?.id ?? `type:${type}`} options={mainOptions}
        onChange={event => choose(rows[0], event.target.value)} />
    </div>
    {!main && type === 'other' && <Numeric label="Valor do filamento (R$/kg)" name="filamentPrice" value={fields.filamentPrice ?? ''}
      onChange={event => onField('filamentPrice', event.target.value)} min={0.01} max={MAX_FILAMENT_PRICE_PER_KG} step={0.01} />}
    {rows.slice(1).map((row, i) => <div className="quote-color" key={row}>
      <div className="fields quote-material">
        <Numeric label={`Peso da cor ${i + 2} (g)`} {...weight(row)} required={false} />
        <Select label={`Filamento da cor ${i + 2}`} value={rollOf(rolls, fields, row)?.id ?? ''} options={colorOptions}
          onChange={event => choose(row, event.target.value)} />
      </div>
      {Number(fields[`purge-${row}`]) > 0 && <Numeric label={`Purga da cor ${i + 2} (g)`} name={`purge-${row}`}
        value={fields[`purge-${row}`] ?? ''} onChange={event => onField(`purge-${row}`, event.target.value)} required={false} />}
      <button type="button" className="quote-color-remove" aria-label={`Remover cor ${i + 2}`} onClick={() => {
        onRows(rows.filter(item => item !== row));
        for (const name of ['grams', 'purge', 'roll']) onField(`${name}-${row}`, undefined);
      }}><X aria-hidden="true" /></button>
    </div>)}
    <div className="quote-color-add">
      <Button size="small" disabled={rows.length >= 32} onClick={() => onRows([...rows, crypto.randomUUID()])}>
        <Plus aria-hidden="true" /> Outra cor</Button>
      {hint && <small>{several ? 'Informe o peso de cada cor como o fatiador mostra, com a purga.'
        : 'Peça com várias cores? Informe o peso de cada uma.'}
        {main ? ' O estoque de cada rolo baixa quando a encomenda entra em produção.' : ''}</small>}
    </div>
  </>;
}
