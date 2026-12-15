'use client';

import { useState } from 'react';
import { Download, Radio, RefreshCw, Unplug } from 'lucide-react';
import type { Data, Printer } from '../data';
import { download } from '../format';
import { bridgeScript, cleanPrinterAddress, finishTime, liveView, type LiveRecord } from '../printer-live';
import type { PrinterLive } from '../use-printer-live';
import { accountServer } from '../use-workspace';
import { Button } from './ui/button';
import { Field } from './ui/form';

/** Live cards of the printers that have a bridge, for Início and Encomendas. */
export function PrinterLiveCards({ live, data, compact = false, onSetup }: {
  live: PrinterLive; data: Data; compact?: boolean; onSetup?: () => void;
}) {
  const { bridges, records, now } = live;
  if (!Array.isArray(bridges) || !bridges.length) return null;
  return <section className={compact ? 'printer-live-list compact' : 'printer-live-list'} aria-label="Impressoras agora">
    {bridges.map(({ printerId }) => {
      const printer = data.printers.find(item => item.id === printerId);
      const record = records.find(item => item.printerId === printerId)
        ?? { printerId, status: { state: 'standby' }, updatedAt: '' } satisfies LiveRecord;
      return <PrinterLiveCard key={printerId} name={printer?.name ?? 'Impressora'} record={record} now={now} onSetup={onSetup} />;
    })}
  </section>;
}

function PrinterLiveCard({ name, record, now, onSetup }: { name: string; record: LiveRecord; now: Date; onSetup?: () => void }) {
  const view = liveView(record, now);
  return <article className="printer-live" data-kind={view.kind} aria-live="polite">
    <div className="printer-live-head">
      <span className="printer-live-dot" aria-hidden="true" />
      <small>{name} · ao vivo</small>
      {onSetup && (view.kind === 'stale' || view.kind === 'offline') &&
        <button type="button" className="link-button" onClick={onSetup}>Ajuda</button>}
    </div>
    <strong className="printer-live-title">{view.title}</strong>
    {view.progress !== null && <div className="printer-live-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.floor(view.progress * 100)} aria-label="Progresso da impressão">
      <span style={{ width: `${view.progress * 100}%` }} /></div>}
    <p>{view.detail}</p>
    {view.facts.length > 0 && <small className="printer-live-facts">{view.facts.join(' · ')}</small>}
  </article>;
}

/** Connects a printer to the app through the bridge: download, instructions, status and disconnect. */
export function PrinterLiveSetup({ printer, live, data }: { printer: Printer; live: PrinterLive; data: Data }) {
  const addressKey = `buzzy-printer-address-${printer.id}`;
  const [address, setAddress] = useState(() => { try { return localStorage.getItem(addressKey) ?? ''; } catch { return ''; } });
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const { bridges } = live;
  const linked = Array.isArray(bridges) && bridges.some(item => item.printerId === printer.id);
  // Connected but nothing received yet: the steps stay on screen to help find what is missing.
  const record = live.records.find(item => item.printerId === printer.id);
  const waiting = linked && !record;
  const lastSignal = record && Math.max(Date.parse(record.updatedAt) || 0, record.observedAt ?? 0);

  async function downloadBridge() {
    const host = cleanPrinterAddress(address);
    if (!host) return setError('Informe o endereço da impressora, como 192.168.0.50 (aparece na tela da impressora, em Rede).');
    if (!accountServer) return setError('Entre na sua conta para conectar a impressora.');
    if (linked && !window.confirm('Baixar uma ponte nova? A ponte que está rodando agora deixa de funcionar e precisa ser trocada pela nova.')) return;
    setWorking(true);
    setError('');
    try {
      const response = await fetch('/ponte/buzzy-ponte.py', { cache: 'no-store' });
      if (!response.ok) throw new Error('Não foi possível baixar a ponte. Confira a internet e tente de novo.');
      const template = await response.text();
      const token = await live.connect(printer.id);
      try { localStorage.setItem(addressKey, host); } catch { /* private mode: the address is typed again next time */ }
      await download('buzzy-ponte.py', bridgeScript(template, { ...accountServer, token, printer: host, name: printer.name }), 'text/x-python');
      setDownloaded(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível criar a ponte.');
    } finally {
      setWorking(false);
    }
  }

  async function disconnect() {
    if (!window.confirm(`Desconectar ${printer.name}? A ponte para de enviar e o app deixa de mostrar a impressora ao vivo.`)) return;
    setWorking(true);
    setError('');
    try {
      await live.disconnect(printer.id);
      setDownloaded(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível desconectar.');
    } finally {
      setWorking(false);
    }
  }

  return <section className="panel printer-live-setup" aria-labelledby={`live-${printer.id}`}>
    <h2 id={`live-${printer.id}`}><Radio aria-hidden="true" /> {printer.name}: acompanhar em tempo real</h2>
    {bridges === 'demo' ? <p>Entre na sua conta para conectar a impressora. Na demonstração o acompanhamento não funciona.</p>
      : bridges === 'unavailable' ? <p>Para usar, aplique no Supabase a migração <code>20261215120000_buzzy_printer_live.sql</code>.</p>
      : <>
        {linked && <PrinterLiveCards live={{ ...live, bridges: [{ printerId: printer.id, createdAt: '' }] }} data={data} compact />}
        <p>O app não alcança a rede da sua casa, então um programa pequeno, a <strong>ponte</strong>, roda num computador ligado no
          mesmo Wi-Fi da impressora. Ela só lê o status (não comanda a impressora) e envia para a sua conta a cada poucos segundos.</p>
        <div className="fields">
          <Field label="Endereço da impressora na rede" name="printer-address" value={address} placeholder="192.168.0.50"
            onChange={event => setAddress(event.target.value)} inputMode="decimal" autoComplete="off" required={false} />
        </div>
        <div className="row">
          <Button variant={linked ? undefined : 'primary'} onClick={() => void downloadBridge()} disabled={working || bridges === 'loading'}>
            <Download aria-hidden="true" /> {linked ? 'Baixar a ponte de novo' : 'Baixar a ponte'}</Button>
          {linked && <Button className="danger" onClick={() => void disconnect()} disabled={working}>
            <Unplug aria-hidden="true" /> Desconectar</Button>}
        </div>
        {error && <p className="status error" role="alert">{error}</p>}
        {live.problem && <p className="status error" role="alert">Não foi possível ler o status na conta: {live.problem}</p>}
        {linked && <p className="printer-live-note">
          {lastSignal ? <>Último sinal da ponte {live.now.getTime() - lastSignal < 12 * 3_600_000
            ? `às ${new Date(lastSignal).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
            : finishTime(new Date(lastSignal), live.now)}. </>
            : <>A conta ainda não recebeu nada desta ponte. </>}
          <button type="button" className="link-button" onClick={() => void live.reload()}>
            <RefreshCw aria-hidden="true" /> Atualizar agora</button></p>}
        {(downloaded || !linked || waiting) && <ol className="printer-live-steps">
          <li>No computador que fica ligado (Windows, Mac ou Linux), instale o Python em <strong>python.org</strong>.
            No Windows, marque <strong>Add python.exe to PATH</strong> na instalação.</li>
          <li>Coloque o arquivo <strong>buzzy-ponte.py</strong> numa pasta fixa (por exemplo, Documentos) e dê dois cliques nele.
            Abre uma janela preta: deixe ela aberta. No Mac ou Linux, rode <code>python3 buzzy-ponte.py</code>.</li>
          <li>Em alguns segundos esta tela e o Início mostram a impressora ao vivo.</li>
          <li>Se nada aparecer, leia a janela da ponte: ela diz o que falta (linhas com <strong>[!!]</strong>). Se a janela não abrir
            ou fechar sozinha, abra a pasta do arquivo, digite <code>cmd</code> na barra de endereço, aperte Enter e rode
            {' '}<code>py buzzy-ponte.py</code>. A ponte também grava tudo em <strong>buzzy-ponte-log.txt</strong>, na mesma pasta.</li>
          <li>Para iniciar sozinho com o Windows: aperte Win+R, digite <code>shell:startup</code> e coloque ali um atalho do arquivo.
            Deixe o computador sem entrar em suspensão, senão a ponte para.</li>
        </ol>}
        <p className="printer-live-note">O arquivo da ponte tem uma chave que só serve para enviar o status desta impressora: não abre seus dados.
          Se perder o arquivo ou trocar de computador, baixe a ponte de novo (a anterior para de funcionar). Se o endereço da impressora
          mudar, a ponte procura a impressora na rede sozinha.</p>
      </>}
  </section>;
}
