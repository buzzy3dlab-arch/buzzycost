'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import type { Data, Proposal } from '../data';
import { displayDate, download, money, text, today } from '../format';
import type { ReadCatalogPhotos } from '../photos';
import { createProposalPdf } from '../proposal-pdf';
import { addDays, approveProposal, proposalMessage, proposalNumber, proposalStatus, proposalTotal, type ProposalSeed } from '../proposals';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { QuoteCopyFeedback } from './copy-quote';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

type CommonProps = { data: Data; busy: boolean; save: Save; onClose: () => void; reload?: () => void };

export function ProposalEditor({ seed, data, busy, save, onClose, reload, onSaved }: CommonProps & {
  seed: ProposalSeed; onSaved: (id: string) => void;
}) {
  const [createdOn] = useState(today);
  const [dueDate, setDueDate] = useState('');
  const [validUntil, setValidUntil] = useState(() => addDays(createdOn, 7));
  const [error, setError] = useState('');
  const total = proposalTotal(seed);

  async function saveProposal(values: FormData) {
    if (busy) return;
    const customer = text(values, 'customer');
    const name = text(values, 'name');
    if (!customer || !name || !dueDate || !validUntil || validUntil < createdOn || validUntil > dueDate ||
        !Number.isFinite(total) || total > 1e12) {
      setError('Confira o cliente, a peça, os valores e as datas do orçamento.');
      return;
    }
    const proposal: Proposal = {
      ...seed, id: crypto.randomUUID(), name, customer, dueDate, validUntil, issuedOn: createdOn,
      description: text(values, 'description') || undefined
    };
    setError('');
    if (await save({ ...data, proposals: [...data.proposals, proposal] }, 'Orçamento salvo.')) onSaved(proposal.id);
    else setError('Não foi possível salvar o orçamento. Tente novamente.');
  }

  return <CatalogDialog title="Gerar orçamento" onClose={onClose}>
    <p><strong>{money(total)}</strong> · {seed.units} un. · {money(seed.unitPrice)} por peça</p>
    {!seed.productId && <p>Para usar a foto da peça no PDF, gere o orçamento a partir do Catálogo.</p>}
    <form className="proposal-form" onSubmit={submitData(saveProposal)}>
      <Field label="Nome do cliente" name="customer" maxLength={160} required />
      <Field label="Peça" name="name" maxLength={160} defaultValue={seed.name} required />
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
      <Submit busy={busy}>Salvar orçamento</Submit>
    </form>
  </CatalogDialog>;
}

export function ProposalDetail({ proposal, data, busy, save, onClose, reload, readPhotos, onViewOrders }: CommonProps & {
  proposal: Proposal; readPhotos: ReadCatalogPhotos; onViewOrders: () => void;
}) {
  const [documentSource] = useState(proposal);
  const [pdf, setPdf] = useState<{ file: File; photoIncluded: boolean }>();
  const [pdfError, setPdfError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [copy, setCopy] = useState<{ content: string; copied: boolean } | null>(null);
  const [approvalFailed, setApprovalFailed] = useState(false);
  const [sharingError, setSharingError] = useState(false);
  const number = proposalNumber(proposal.id);
  const canShare = pdf && navigator.canShare?.({ files: [pdf.file] });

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
    const content = proposalMessage(proposal);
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
      : 'O cliente aprovou este orçamento? A encomenda será criada em A produzir.')) return;
    const next = approveProposal(data, proposal.id, crypto.randomUUID(), new Date().toISOString());
    if (!next) return;
    setApprovalFailed(false);
    if (!await save(next, 'Aprovação registrada. Encomenda criada em A produzir.')) setApprovalFailed(true);
  }

  return <CatalogDialog title={`Orçamento ${number}`} onClose={onClose}>
    <div className="proposal-identity proposal-detail-heading">
      <strong>{proposal.name}</strong><p>{proposal.customer}</p>
    </div>
    <Tag neutral={Boolean(proposal.orderId)}>{proposalStatus(proposal, today())}</Tag>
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
    </div>
    {pdf && proposal.productId && !pdf.photoIncluded && <p>PDF pronto. A peça está sem foto disponível no Catálogo.</p>}
    {sharingError && <p role="status">Baixe o PDF para compartilhar pelo seu dispositivo.</p>}
    <QuoteCopyFeedback result={copy} />
    {reload ? <ReloadProposal reload={reload} /> : approvalFailed && <p className="status error" role="alert">Não foi possível registrar a aprovação. Tente novamente.</p>}
    <div className="row proposal-approval">
      {proposal.orderId
        ? <Button variant="primary" onClick={onViewOrders}>Ver encomendas</Button>
        : <Button variant="primary" disabled={busy} onClick={() => void approve()}><Check aria-hidden="true" /> Registrar aprovação</Button>}
    </div>
  </CatalogDialog>;
}

function ReloadProposal({ reload }: { reload: () => void }) {
  return <div className="row">
    <p role="alert">Os dados mudaram em outra aba. Recarregue antes de continuar.</p>
    <Button onClick={reload}>Recarregar no formulário</Button>
  </div>;
}
