'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Download, Link2, MessageCircle, Package, Share2, Trash2, User } from 'lucide-react';
import type { Data, Proposal, ProposalItem } from '../data';
import { decimal, displayDate, download, money, text, today } from '../format';
import type { ReadCatalogPhotos } from '../photos';
import { createProposalPdf } from '../proposal-pdf';
import { approveProposal, deleteProposal, evaluateProposalPrice, linkableOrders, linkProposalToOrder, nextProposalNumber, proposalFollowUp, proposalState, proposalDates, proposalFollowUpMessage, proposalMessage,
  proposalNumber, proposalStatus, proposalTotal, type ProposalSeed } from '../proposals';
import { findCustomer, whatsappLink } from '../customers';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { CustomerOptions } from './customers';
import type { Links } from './links';
import { QuoteCopyFeedback } from './copy-quote';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';
import { orderStageNames } from '../orders';

type CommonProps = { data: Data; busy: boolean; save: Save; onClose: () => void; reload?: () => void };

export function ProposalEditor({ seed, data, busy, save, onClose, reload, onSaved }: CommonProps & {
  seed: ProposalSeed; onSaved: (id: string) => void;
}) {
  const [createdOn] = useState(today);
  const [dueDate, setDueDate] = useState(() => proposalDates(data.settings, createdOn).dueDate);
  const [validUntil, setValidUntil] = useState(() => proposalDates(data.settings, createdOn).validUntil);
  const [error, setError] = useState('');
  const { pricing: lotPricing, customer: seedCustomer, ...lot } = seed;
  // A single piece can be quoted in any quantity: the catalog lot of 70 sells 28 at the same price per piece.
  const [units, setUnits] = useState(String(seed.units));
  const quantity = Number(units);
  const validQuantity = Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 1e6;
  const reference = seed.items || !validQuantity ? lot : { ...lot, units: quantity };
  const pricing = seed.items || !validQuantity || quantity === seed.units ? lotPricing
    : { ...lotPricing, cost: Math.round(lotPricing.cost / seed.units * quantity * 100) / 100,
      // Fees copied from the saved lot are a lump sum for the whole lot: they follow the quantity too.
      ...(lotPricing.feesFromSavedQuote ? { rate: { ...lotPricing.rate, fixed: Math.round(lotPricing.rate.fixed / seed.units * quantity * 100) / 100 } } : {}) };
  const suggestedTotal = proposalTotal(reference);
  const [typed, setTyped] = useState<{ value: string; perPiece?: number } | null>(null);
  const agreed = typed?.value ?? suggestedTotal.toFixed(2);
  const price = evaluateProposalPrice(agreed, pricing);

  function changeUnits(value: string) {
    const next = Number(value);
    setUnits(value);
    if (!typed || !(next >= 1)) return;
    // A typed value keeps its price per piece while the quantity changes.
    const perPiece = typed.perPiece ?? (Number(typed.value) || 0) / (quantity >= 1 ? quantity : seed.units);
    setTyped({ value: (Math.round(perPiece * next * 100) / 100).toFixed(2), perPiece });
  }

  async function saveProposal(values: FormData) {
    if (busy) return;
    const customer = text(values, 'customer');
    const name = text(values, 'name');
    if (!customer || !name || !dueDate || !validUntil || validUntil < createdOn || validUntil > dueDate || !price || !validQuantity) {
      setError('Confira o cliente, a peça, os valores e as datas do orçamento.');
      return;
    }
    if (price.safety === 'loss') return;
    if (price.safety === 'below-margin' && !window.confirm('Este valor está abaixo da sua margem mínima. Salvar o orçamento mesmo assim?')) return;
    const proposal: Proposal = {
      ...reference, total: price.revenue, id: crypto.randomUUID(), number: nextProposalNumber(data.proposals),
      name, customer, dueDate, validUntil, issuedOn: createdOn,
      description: text(values, 'description') || undefined
    };
    setError('');
    if (await save({ ...data, proposals: [...data.proposals, proposal] }, 'Orçamento salvo.')) onSaved(proposal.id);
    else setError('Não foi possível salvar o orçamento. Tente novamente.');
  }

  return <CatalogDialog title="Gerar orçamento" onClose={onClose}>
    {seed.items ? <ProposalItemsList items={seed.items} /> : <p>{money(seed.unitPrice)} por peça{seed.units > 1 ? ` · cotado em lote de ${seed.units}` : ''}
      {validQuantity && <> · {quantity} un. = <strong>{money(suggestedTotal)}</strong></>}</p>}
    {seed.items && <p>Soma das peças <strong>{money(suggestedTotal)}</strong>. Para dar desconto, mude o valor final.</p>}
    {!seed.productId && !seed.items && <p>Para usar a foto da peça no PDF, gere o orçamento a partir do Catálogo.</p>}
    <form className="proposal-form" onSubmit={submitData(saveProposal)}>
      <Field label="Nome do cliente" name="customer" maxLength={160} required list="proposal-customers" autoComplete="off"
        defaultValue={seedCustomer} />
      <CustomerOptions id="proposal-customers" data={data} />
      <Field label={seed.items ? 'Título do orçamento' : 'Peça'} name="name" maxLength={160} defaultValue={seed.name} required />
      {!seed.items && <Numeric label="Quantidade de peças" name="units" min={1} max={1e6} step={1} value={units}
        onChange={event => changeUnits(event.target.value)} />}
      <Numeric label="Valor final do orçamento (R$)" name="total" max={1e12} step={0.01} value={agreed}
        onChange={event => setTyped({ value: event.target.value })} />
      {price && <div className="proposal-price-preview" aria-live="polite">
        <p>{pricing.currentCosts ? 'Custo atualizado' : 'Custo de produção'}{!seed.items && validQuantity ? ` de ${quantity} ${quantity === 1 ? 'peça' : 'peças'}` : ' do lote'}
          {' '}<strong>{money(pricing.cost)}</strong></p>
        <p>Lucro estimado <strong>{money(price.profit)}</strong>{price.revenue > 0 && <> · Margem {decimal(price.margin)}%</>}</p>
        {price.safety === 'loss' && <p className="order-profit-loss">Este valor gera prejuízo estimado.</p>}
        {price.safety === 'below-margin' &&
          <p className="order-profit-notice">Abaixo da margem mínima de {decimal(pricing.minimumMargin)}%.</p>}
        {!pricing.rate.confirmed &&
          <p>{pricing.feesFromSavedQuote ? 'Taxas estimadas pelo valor salvo na cotação.' : 'Taxas a confirmar.'}</p>}
      </div>}
      <label className="publication-caption">Descrição para o cliente (opcional)
        <textarea name="description" defaultValue={seed.description} maxLength={500} rows={3} />
      </label>
      <div className="fields">
        <Field label="Entrega prevista" type="date" name="dueDate" min={createdOn} max="9999-12-31" value={dueDate} required
          onChange={event => {
            const day = event.target.value;
            setDueDate(day);
            if (day && validUntil > day) setValidUntil(day);
          }} />
        <Field label="Válido até" type="date" name="validUntil" min={createdOn} max={dueDate || '9999-12-31'} value={validUntil} required
          onChange={event => setValidUntil(event.target.value)} />
      </div>
      {reload ? <ReloadProposal reload={reload} /> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy || !price || price.safety === 'loss'}>Salvar orçamento</Submit>
    </form>
  </CatalogDialog>;
}

export function ProposalDetail({ proposal, data, busy, save, onClose, reload, readPhotos, links }: CommonProps & {
  proposal: Proposal; readPhotos: ReadCatalogPhotos; links: Links;
}) {
  const [documentSource] = useState(proposal);
  const [pdf, setPdf] = useState<{ file: File; photoIncluded: boolean }>();
  const [pdfError, setPdfError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [copy, setCopy] = useState<{ content: string; copied: boolean } | null>(null);
  const [approvalFailed, setApprovalFailed] = useState(false);
  const [sharingError, setSharingError] = useState(false);
  const number = proposalNumber(proposal);
  const canShare = pdf && navigator.canShare?.({ files: [pdf.file] });
  const phone = findCustomer(data.customers, proposal.customer)?.phone;
  const followUp = proposalFollowUp(proposal, today());
  const existing = proposal.orderId ? [] : linkableOrders(data, proposal);
  const [linkTo, setLinkTo] = useState('');

  useEffect(() => {
    const request = new AbortController();
    void createProposalPdf(documentSource, readPhotos, request.signal).then(({ file, photoIncluded }) => {
      if (!request.signal.aborted) setPdf({ file: new File([file], `buzzy-orcamento-${number}.pdf`, { type: 'application/pdf' }), photoIncluded });
    }).catch(() => {
      if (!request.signal.aborted) setPdfError(true);
    });
    return () => request.abort();
  }, [documentSource, readPhotos, number, retry]);

  async function copyMessage() {
    const content = proposalMessage(proposal, data.settings);
    try {
      await navigator.clipboard.writeText(content);
      setCopy({ content, copied: true });
    } catch {
      setCopy({ content, copied: false });
    }
  }

  async function sharePdf() {
    if (!pdf) return;
    setSharingError(false);
    try {
      await navigator.share({ title: `Orçamento ${number} · Buzzy 3D Lab`, files: [pdf.file] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setSharingError(true);
    }
  }

  async function approve() {
    if (busy || proposal.orderId) return;
    const expired = proposal.validUntil < today();
    if (!window.confirm(expired
      ? 'A validade deste orçamento encerrou. O cliente confirmou as mesmas condições e o prazo de entrega?'
      : 'O cliente aprovou este orçamento? A encomenda será criada no quadro de Encomendas.')) return;
    const next = approveProposal(data, proposal.id, crypto.randomUUID(), new Date().toISOString());
    if (!next) return;
    setApprovalFailed(false);
    if (!await save(next, 'Aprovação registrada. Encomenda criada.')) setApprovalFailed(true);
  }

  async function link() {
    const next = linkTo ? linkProposalToOrder(data, proposal.id, linkTo) : null;
    if (busy || !next) return;
    setApprovalFailed(false);
    if (!await save(next, 'Orçamento marcado como aprovado e ligado à encomenda.')) setApprovalFailed(true);
  }

  async function remove() {
    if (busy || !window.confirm(proposal.orderId
      ? `Excluir o orçamento ${number}? A encomenda criada a partir dele continua em Encomendas.`
      : `Excluir o orçamento ${number}?`)) return;
    if (await save(deleteProposal(data, proposal.id), 'Orçamento excluído.', undefined, { undoable: true })) onClose();
  }

  return <CatalogDialog title={`Orçamento ${number}`} onClose={onClose}>
    <div className="proposal-identity proposal-detail-heading">
      <strong>{proposal.name}</strong>
      <div className="row record-links">
        <Button size="small" onClick={() => links.openCustomer(proposal.customer)}><User aria-hidden="true" /> {proposal.customer}</Button>
        {proposal.productId && data.products.some(item => item.id === proposal.productId) &&
          <Button size="small" onClick={() => links.openProduct(proposal.productId!)}><Package aria-hidden="true" /> Ver peça no Catálogo</Button>}
      </div>
    </div>
    <Tag neutral={Boolean(proposal.orderId) || proposalState(proposal, today()) === 'declined'}>{proposalStatus(proposal, today())}</Tag>
    {proposal.items && <ProposalItemsList items={proposal.items} />}
    <dl>
      <div><dt>Quantidade</dt><dd>{proposal.units} un.</dd></div>
      <div><dt>Valor total</dt><dd>{money(proposalTotal(proposal))}</dd></div>
      <div><dt>Entrega prevista</dt><dd>{displayDate(proposal.dueDate)}</dd></div>
      <div><dt>Válido até</dt><dd>{displayDate(proposal.validUntil)}</dd></div>
    </dl>
    {proposal.description && <p>{proposal.description}</p>}
    <div className="row publication-actions">
      {pdf ? <>
        <Button onClick={() => void download(pdf.file.name, pdf.file, pdf.file.type)}><Download aria-hidden="true" /> Baixar PDF</Button>
        {canShare && <Button onClick={() => void sharePdf()}><Share2 aria-hidden="true" /> Compartilhar PDF</Button>}
      </> : pdfError ? <Button onClick={() => { setPdfError(false); setRetry(count => count + 1); }}>Tentar gerar PDF</Button>
        : <span role="status">Preparando PDF…</span>}
      <Button onClick={() => void copyMessage()}><Copy aria-hidden="true" /> Copiar mensagem</Button>
      <a className="button" target="_blank" rel="noopener noreferrer" href={whatsappLink(proposalMessage(proposal, data.settings), phone)}>
        <MessageCircle aria-hidden="true" /> Enviar no WhatsApp</a>
      {followUp && <a className="button" target="_blank" rel="noopener noreferrer" href={whatsappLink(proposalFollowUpMessage(proposal), phone)}>
        <MessageCircle aria-hidden="true" /> Lembrar cliente</a>}
    </div>
    {!phone && <p>Cadastre o WhatsApp de {proposal.customer} em Clientes para abrir a conversa direto.</p>}
    {followUp && <p className="order-profit-notice">{followUp === 'expired'
      ? 'A validade encerrou sem resposta do cliente.' : 'A validade termina em até 2 dias.'} Que tal mandar um lembrete?</p>}
    {pdf && proposal.productId && !pdf.photoIncluded && <p>PDF pronto. A peça está sem foto disponível no Catálogo.</p>}
    {sharingError && <p role="status">Baixe o PDF para compartilhar pelo seu dispositivo.</p>}
    <QuoteCopyFeedback result={copy} />
    {reload ? <ReloadProposal reload={reload} /> : approvalFailed && <p className="status error" role="alert">Não foi possível registrar a aprovação. Tente novamente.</p>}
    <div className="row proposal-approval">
      {proposal.orderId
        ? <Button variant="primary" onClick={() => links.openOrder(proposal.orderId!)}>Ver encomenda</Button>
        : <Button variant="primary" disabled={busy} onClick={() => void approve()}><Check aria-hidden="true" /> Registrar aprovação</Button>}
      <Button disabled={busy} onClick={() => void remove()}><Trash2 aria-hidden="true" /> Excluir orçamento</Button>
    </div>
    {existing.length > 0 && <div className="proposal-link">
      <p>Já criou a encomenda deste pedido em Encomendas? Ligue o orçamento a ela: ele fica aprovado e nenhuma encomenda nova é criada.</p>
      <div className="row">
        <Select label={`Encomenda de ${proposal.customer}`} value={linkTo} onChange={event => setLinkTo(event.target.value)}
          options={[{ id: '', name: 'Escolha a encomenda' }, ...existing.map(order => ({ id: order.id,
            name: `${order.name} · ${money(order.total)} · ${orderStageNames[order.status]}` }))]} />
        <Button disabled={busy || !linkTo} onClick={() => void link()}><Link2 aria-hidden="true" /> Ligar à encomenda</Button>
      </div>
    </div>}
  </CatalogDialog>;
}

function ProposalItemsList({ items }: { items: ProposalItem[] }) {
  return <ul className="order-items proposal-items">{items.map(item => <li key={item.id}>
    <span>{item.units}× {item.name}</span><small>{money(Math.round(item.unitPrice * 100) * item.units / 100)}</small>
  </li>)}</ul>;
}

function ReloadProposal({ reload }: { reload: () => void }) {
  return <div className="row">
    <p role="alert">Os dados mudaram em outra aba. Recarregue antes de continuar.</p>
    <Button onClick={reload}>Recarregar no formulário</Button>
  </div>;
}
