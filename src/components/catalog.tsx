'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Calculator, FileDown, ImagePlus, Images, Plus } from 'lucide-react';
import { filamentNames } from '../catalog';
import { reviewCatalogPrice } from '../catalog-review';
import type { Data, Product } from '../data';
import { decimal, displayDate, money, searchKey } from '../format';
import type { ReadCatalogPhotos } from '../photos';
import { profitPerPrintHour } from '../pricing';
import type { Save } from '../use-workspace';
import { CopyQuote } from './copy-quote';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Select } from './ui/form';

const CatalogPdf = dynamic(() => import('./catalog-publication').then(module => module.CatalogPdf));
const SocialPost = dynamic(() => import('./catalog-publication').then(module => module.SocialPost));

export function Catalog({ data, busy, save, newPrice, openPhoto, recalculate, readPhotos, photoRevision }: {
  data: Data; busy: boolean; save: Save; newPrice: () => void; openPhoto: (product: Product) => void; recalculate: (product: Product) => void;
  readPhotos: ReadCatalogPhotos; photoRevision: number;
}) {
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState('');
  const [reviewPrices, setReviewPrices] = useState(false);
  const [useDefaults, setUseDefaults] = useState(false);
  const [pageItems, setPageItems] = useState<Product[]>([]);
  const [photos, setPhotos] = useState<Map<string, string>>(() => new Map());
  const [publication, setPublication] = useState<{ type: 'pdf' } | { type: 'social'; product: Product } | null>(null);
  const channels = useMemo(() => [...new Set(data.products.map(product => product.channel))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR')), [data.products]);
  const indexed = useMemo(() => data.products.slice().reverse().map(product => ({ product, key: searchKey(product.name) })), [data.products]);
  const search = searchKey(query.trim());
  const activeChannel = channels.length > 1 && channels.includes(channel) ? channel : '';
  const hasCostDefaults = data.settings.defaultPackaging !== undefined || data.settings.defaultFinishing !== undefined;
  const products = useMemo(() => indexed.filter(({ product, key }) =>
    key.includes(search) && (!activeChannel || activeChannel === product.channel))
    .map(({ product }) => product), [indexed, search, activeChannel]);

  useEffect(() => {
    if (!pageItems.length) return;
    const request = new AbortController();
    void readPhotos(pageItems.map(item => item.id), request.signal).then(images => {
      if (!request.signal.aborted) setPhotos(images);
    }).catch(() => {
      if (!request.signal.aborted) setPhotos(new Map());
    });
    return () => request.abort();
  }, [pageItems, photoRevision, readPhotos]);

  return <>
    <PageTitle title="Catálogo" description="Encontre uma peça e use Recalcular para aproveitar os dados da cotação.">
      <div className="row">
        <Button disabled={!data.products.length} aria-expanded={reviewPrices}
          onClick={() => setReviewPrices(current => !current)}>{reviewPrices ? 'Fechar revisão' : 'Revisar preços'}</Button>
        <Button variant="primary" onClick={newPrice}><Plus /> Nova cotação</Button>
      </div>
    </PageTitle>
    <section className="panel">
      {reviewPrices && <div className="catalog-review-options">
        <p>A revisão usa a energia, a impressora e as taxas cadastradas agora. Use Recalcular para ajustar e salvar um preço.</p>
        {hasCostDefaults && <label className="check"><input type="checkbox" checked={useDefaults} onChange={event => setUseDefaults(event.target.checked)} />
          Aplicar embalagem e acabamento padrão na revisão</label>}
      </div>}
      <div className="row period-filter">
        <Field label="Buscar produto" type="search" value={query} onChange={event => setQuery(event.target.value)} />
        {channels.length > 1 && <Select label="Canal" value={activeChannel} onChange={event => setChannel(event.target.value)}
          options={[{ id: '', name: 'Todos os canais' }, ...channels.map(name => ({ id: name, name }))]} />}
        <Button disabled={!products.length} onClick={() => setPublication({ type: 'pdf' })}>
          <FileDown aria-hidden="true" /> Catálogo em PDF
        </Button>
      </div>
      <Table cardsOnMobile columns={['Produto', 'Por peça', 'Ações']} onPageItems={setPageItems}
        empty={data.products.length ? 'Nenhum produto corresponde aos filtros.' : 'Nenhum produto salvo. Use a calculadora para adicionar ao catálogo.'}
        items={products} filter={JSON.stringify([search, activeChannel])}
        cells={product => {
          const review = reviewPrices ? reviewCatalogPrice(product, data, useDefaults) : undefined;
          const current = review?.kind === 'ready' ? review : undefined;
          const difference = current && Math.round((current.result.unitSale - product.price) * 100) / 100;
          const savedProfit = product.price * product.units - product.cost - product.fees;
          const filament = product.inputs?.filament;
          const photo = photos.get(product.id);
          const photoAction = photo ? 'Abrir foto' : 'Adicionar foto';
          const hourlyProfit = review?.kind === 'blocked' ? null
            : profitPerPrintHour(current?.savedSale.profit ?? savedProfit, (product.inputs?.minutes ?? 0) / 60);
          return [
            <div className="catalog-name">
              <div className="catalog-product">
                <Button className="catalog-thumbnail" aria-label={`${photoAction} de ${product.name}`}
                  title={photoAction} onClick={() => openPhoto(product)}>
                  {photo ? <img src={photo} width={54} height={54} alt="" decoding="async" />
                    : <ImagePlus aria-hidden="true" />}
                </Button>
                <strong>{product.name}</strong>
              </div>
              <small>{product.channel} · {product.units} un.</small>
              {filament && <small>{filamentNames[filament.type]} · {money(filament.pricePerKg)}/kg</small>}
              <small>Precificado em {displayDate(product.date)}</small>
              <div className="row">
                {(current?.estimated ?? product.estimated) && <Tag>Estimativa</Tag>}
                {(current?.taxPending ?? product.taxPending) && <Tag>Taxas não confirmadas</Tag>}
              </div>
            </div>,
            <div className="catalog-price">
              <strong>{reviewPrices && 'Salvo '}{money(product.price)}</strong>
              {current ? <>
                <span>Ideal hoje <strong>{money(current.result.unitSale)}</strong></span>
                <small>{difference ? `Diferença ${difference > 0 ? '+' : ''}${money(difference)}` : 'Mesmo preço'}</small>
                {current.savedSale.revenue > 0 && <small>Margem no preço salvo {decimal(current.savedSale.margin)}%</small>}
                {!current.savedSale.meetsMargin && <div><Tag>Abaixo da margem de {decimal(current.result.minimumMargin)}%</Tag></div>}
              </> : review?.kind === 'blocked' ? <small>{review.reason}</small>
                : <small>Sobra: {money(savedProfit / product.units)}</small>}
              {hourlyProfit !== null && <small>Lucro por hora no preço salvo {money(hourlyProfit)}/h</small>}
            </div>,
            <div className="row catalog-actions">
              <Button size="small" variant="primary" onClick={() => recalculate(current ? { ...product, inputs: current.inputs } : product)}>
                <Calculator /> Recalcular
              </Button>
              <CopyQuote size="small" name={product.name} units={product.units} unitPrice={product.price} />
              <Button size="small" onClick={() => setPublication({ type: 'social', product })}>
                <Images aria-hidden="true" /> Criar post
              </Button>
              <Button className="catalog-delete" size="small" disabled={busy} onClick={() => {
                if (window.confirm('Excluir esta cotação do catálogo?')) {
                  void save({ ...data, products: data.products.filter(item => item.id !== product.id) }, 'Produto excluído.');
                }
              }}>Excluir</Button>
            </div>];
        }} />
    </section>
    {publication?.type === 'pdf' && <CatalogPdf products={products} readPhotos={readPhotos} onClose={() => setPublication(null)} />}
    {publication?.type === 'social' && <SocialPost product={publication.product} readPhotos={readPhotos} onClose={() => setPublication(null)} />}
  </>;
}
