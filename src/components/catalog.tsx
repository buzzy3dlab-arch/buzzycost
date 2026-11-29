'use client';

import { useMemo, useState } from 'react';
import { ImagePlus, Plus } from 'lucide-react';
import type { Data, Product } from '../data';
import { money, searchKey } from '../format';
import type { Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Select } from './ui/form';

export function Catalog({ data, busy, save, newPrice, sell, openPhoto }: {
  data: Data; busy: boolean; save: Save; newPrice: () => void; sell: (product: Product) => void; openPhoto: (product: Product) => void;
}) {
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState('');
  const channels = useMemo(() => [...new Set(data.products.map(product => product.channel))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR')), [data.products]);
  const indexed = useMemo(() => data.products.slice().reverse().map(product => ({ product, key: searchKey(product.name) })), [data.products]);
  const search = searchKey(query.trim());
  const products = indexed.filter(({ product, key }) => key.includes(search) && (!channel || channel === product.channel))
    .map(({ product }) => product);
  return <>
    <PageTitle title="Catálogo" description="Confira as cotações salvas automaticamente e adicione uma foto a cada produto.">
      <Button variant="primary" onClick={newPrice}><Plus /> Nova precificação</Button>
    </PageTitle>
    <section className="panel">
      <div className="row period-filter">
        <Field label="Buscar produto" type="search" value={query} onChange={event => setQuery(event.target.value)} />
        <Select label="Canal" value={channel} onChange={event => setChannel(event.target.value)}
          options={[{ id: '', name: 'Todos os canais' }, ...channels.map(name => ({ id: name, name }))]} />
      </div>
      <Table columns={['Produto', 'Por peça', 'Ações']}
        empty={data.products.length ? 'Nenhum produto corresponde aos filtros.' : 'Nenhum produto salvo. Use a calculadora para adicionar ao catálogo.'}
        items={products} filter={JSON.stringify([search, channel])}
        cells={product => [
          <div className="catalog-name">
            <strong>{product.name}</strong>
            <small>{product.channel} · {product.units} un.</small>
            <div className="row">
              {product.estimated && <Tag>Estimativa</Tag>}{product.taxPending && <Tag>Taxas não confirmadas</Tag>}
            </div>
          </div>,
          <div className="catalog-price">
            <strong>{money(product.price)}</strong>
            <small>Sobra: {money(product.price - (product.cost + product.fees) / product.units)}</small>
          </div>,
          <div className="row">
            <Button size="small" onClick={() => openPhoto(product)}><ImagePlus /> Foto</Button>
            <Button size="small" onClick={() => sell(product)}>Registrar venda</Button>
            <Button size="small" disabled={busy} onClick={() => {
              if (window.confirm('Excluir esta cotação do catálogo? A foto permanece associada ao identificador para restauração de backup.')) {
                void save({ ...data, products: data.products.filter(item => item.id !== product.id) }, 'Produto excluído.');
              }
            }}>Excluir</Button>
          </div>]} />
    </section>
  </>;
}
