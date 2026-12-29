'use client';

import { useState } from 'react';
import { Box, ExternalLink, Radar, RefreshCw, Star } from 'lucide-react';
import type { MarketItem } from '../data';
import { displayDate, money, searchKey } from '../format';
import { modelSearches } from '../market';
import { marketDemandNames, marketSeasonNames } from '../market-options';
import { radarSummary, type RadarRun, type RadarTrend } from '../market-radar';
import type { MarketRadar } from '../use-market-radar';
import { Button } from './ui/button';
import { Tag } from './ui/display';

const directions = { rising: 'Em alta', stable: 'Estável', falling: 'Em queda' };
const evidenceNames = { sales: 'Indício de venda', popularity: 'Modelo popular' };
const dollars = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' }).format;
const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, '');
const preview = 6;

/** A picture from another site can stop loading at any time: then the product goes without it. */
function TrendPhoto({ name, photo }: { name: string; photo: NonNullable<RadarTrend['photo']> }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return <a className="market-photo" href={photo.source} target="_blank" rel="noopener noreferrer" aria-label={`Foto de ${name}, em ${siteName(photo.source)}`}>
    <img src={photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} /></a>;
}

function ModelSearch({ trend }: { trend: RadarTrend }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button size="small" aria-expanded={open} aria-label={`Buscar modelo 3D de ${trend.name}`} onClick={() => setOpen(!open)}><Box aria-hidden="true" /> Buscar modelo 3D</Button>
    {open && <div className="market-models"><span className="row">{modelSearches(trend.search ?? trend.name).map(site =>
      <a key={site.name} className="button small" href={site.url} target="_blank" rel="noopener noreferrer">{site.name} <ExternalLink aria-hidden="true" /></a>)}</span>
      <small>Antes de vender, confira se a licença do modelo permite uso comercial.</small></div>}
  </>;
}

export function MarketRadarPanel({ radar, items, busy, onFavorite, onOpen }: {
  radar: MarketRadar; items: readonly MarketItem[]; busy: boolean; onFavorite: (trend: RadarTrend, run: RadarRun) => void; onOpen: (id: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState('');
  const [expanded, setExpanded] = useState(false);
  const { latest, running, failure, fresh, monthCost } = radarSummary(radar.runs);
  const followed = new Map(items.map(item => [searchKey(item.name), item.id]));
  // Proof of sale first; the AI's order is kept inside each kind.
  const trends = [...latest?.result?.trends ?? []].sort((a, b) => Number(b.evidence === 'sales') - Number(a.evidence === 'sales'));
  const problem = message || (failure ? `A última pesquisa falhou: ${failure}` : '');

  async function search() {
    setAsking(true);
    setMessage('');
    setMessage(await radar.search() ?? '');
    setAsking(false);
  }

  return <section className="panel market-radar" aria-labelledby="market-radar-title">
    <div className="panel-head">
      <h2 id="market-radar-title"><Radar aria-hidden="true" /> Em alta na impressão 3D</h2>
      {radar.state === 'ready' && <Button size="small" disabled={asking || running} onClick={() => void search()}>
        <RefreshCw aria-hidden="true" /> {asking || running ? 'Pesquisando…' : 'Pesquisar agora'}</Button>}
    </div>
    {radar.state === 'demo' && <p>Com a conta conectada, a IA pesquisa toda semana o que está em alta e mostra aqui para você favoritar.</p>}
    {radar.state === 'loading' && <p role="status">Carregando radar…</p>}
    {radar.state === 'unavailable' && <p>O radar automático ainda não foi ativado no Supabase. O passo a passo está no README, em Radar automático.</p>}
    {radar.state === 'error' && <p role="alert">Não foi possível carregar o radar. Ele tenta de novo quando você voltar ao app.</p>}
    {running && <p role="status">A IA está pesquisando. Leva até 3 minutos e você pode sair desta tela.</p>}
    {!running && problem && <p className="status error" role="alert">{problem}</p>}
    {radar.state === 'ready' && !latest && !running && <p>Nenhuma pesquisa concluída ainda.</p>}
    {latest && <>
      <p>Pesquisa de {displayDate(latest.date)}. São indícios encontrados pela IA na web, não números oficiais de venda. Confira as fontes antes de produzir. As fotos vêm da busca e podem mostrar um produto parecido.</p>
      <ul className="market-trends">{(expanded ? trends : trends.slice(0, preview)).map(trend => {
        const id = followed.get(searchKey(trend.name));
        return <li key={trend.name}>
          {trend.photo && <TrendPhoto key={trend.photo.url} name={trend.name} photo={trend.photo} />}
          <strong>{trend.name}</strong>
          <span className="row">{trend.evidence && <Tag neutral={trend.evidence !== 'sales'}>{evidenceNames[trend.evidence]}</Tag>}
            {fresh.has(trend.name) && <Tag>Novo</Tag>}<Tag neutral>{directions[trend.direction]}</Tag>
            <Tag neutral>Procura {marketDemandNames[trend.demand].toLocaleLowerCase('pt-BR')}</Tag>
            {trend.season && <Tag neutral>{marketSeasonNames[trend.season]}</Tag>}</span>
          <p>{trend.reason}</p>
          <small>{trend.price ? `Preço visto: ${money(trend.price)} · ` : ''}{trend.links.map((link, index) => <span key={link}>{index > 0 && ' · '}
            <a href={link} target="_blank" rel="noopener noreferrer">{siteName(link)} <ExternalLink aria-hidden="true" /></a></span>)}</small>
          <div className="row market-actions">{id ? <Button size="small" onClick={() => onOpen(id)}><Star aria-hidden="true" fill="currentColor" /> Nos favoritos</Button>
            : <Button size="small" disabled={busy} aria-label={`Favoritar ${trend.name}`} onClick={() => onFavorite(trend, latest)}><Star aria-hidden="true" /> Favoritar</Button>}
            <ModelSearch trend={trend} /></div>
        </li>;
      })}</ul>
      {trends.length > preview && <Button size="small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Mostrar menos' : `Ver mais (${trends.length - preview})`}</Button>}
      {latest.cost !== undefined && <p>Custo estimado: {dollars(latest.cost)} nesta pesquisa, {dollars(monthCost)} no mês.</p>}
      {latest.result!.stores.length > 0 && <details className="market-help"><summary>Lojas em destaque</summary>
        <ul className="market-stores">{latest.result!.stores.map(store => <li key={store.link}>
          <a href={store.link} target="_blank" rel="noopener noreferrer">{store.name}</a> <small>{store.reason}</small></li>)}</ul></details>}
    </>}
  </section>;
}
