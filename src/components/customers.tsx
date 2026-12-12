'use client';

import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, FileText, MessageCircle, Pencil, Plus, Search } from 'lucide-react';
import { customerKey, customerSummaries, instagramUsername, updateCustomer, whatsappLink } from '../customers';
import type { Customer, Data, Proposal } from '../data';
import { displayDate, money, searchKey, text, today } from '../format';
import { orderStageNames } from '../orders';
import { proposalNumber, proposalState, proposalStatus, proposalTotal } from '../proposals';
import type { Focus, Links } from './links';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

export function CustomerOptions({ id, data }: { id: string; data: Data }) {
  return <datalist id={id}>{data.customers.map(customer => <option key={customer.id} value={customer.name} />)}</datalist>;
}

export function Customers({ data, busy, save, reload, focus, links }: {
  data: Data; busy: boolean; save: Save; reload?: () => void; focus: Focus; links: Links;
}) {
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const viewed = data.customers.find(customer => customer.id === viewing);

  useEffect(() => {
    if (focus && data.customers.some(customer => customer.id === focus.id)) setViewing(focus.id);
    // Run only when a new shortcut points here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const [query, setQuery] = useState('');
  const search = searchKey(query.trim());
  // Totals change only with the data; typing in the search only filters them.
  const all = useMemo(() => customerSummaries(data).map(summary => ({ ...summary,
    searchText: searchKey(`${summary.customer.name} ${summary.customer.phone ?? ''} ${summary.customer.email ?? ''} ${summary.customer.instagram ? '@' + summary.customer.instagram : ''}`) }))
    .sort((a, b) => b.total - a.total || a.customer.name.localeCompare(b.customer.name, 'pt-BR')), [data]);
  const summaries = useMemo(() => all.filter(summary => summary.searchText.includes(search)), [all, search]);

  return <>
    <PageTitle title="Clientes" description="Contatos e histórico de pedidos. Os nomes usados em encomendas e orçamentos entram aqui automaticamente.">
      <Button variant="primary" disabled={busy} onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Novo cliente</Button>
    </PageTitle>
    <section className="panel proposal-list customer-list" aria-label="Cadastro de clientes">
      {data.customers.length > 0 && <div className="catalog-search proposal-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Buscar cliente" placeholder="Buscar por nome, telefone, e-mail ou Instagram…" value={query}
          onChange={event => setQuery(event.target.value)} />
      </div>}
      <Table cardsOnMobile columns={['Cliente', 'Pedidos', 'Total em encomendas', 'Ações']}
        items={summaries.map(summary => ({ ...summary, id: summary.customer.id }))} filter={search}
        empty={data.customers.length ? 'Nenhum cliente encontrado.' : 'Cadastre um cliente ou crie uma encomenda com o nome do cliente.'}
        cells={summary => [
          <div className="proposal-identity"><strong>{summary.customer.name}</strong>
            <small>{[summary.customer.phone, summary.customer.email, summary.customer.instagram && `@${summary.customer.instagram}`]
              .filter(Boolean).join(' · ') || 'Sem contato cadastrado'}</small>
            {summary.recurring && <Tag neutral>Recorrente</Tag>}</div>,
          <div className="proposal-identity"><strong>{summary.orders} {summary.orders === 1 ? 'encomenda' : 'encomendas'}</strong>
            <small>{summary.open ? `${summary.open} em aberto · ` : ''}{summary.pendingProposals
              ? `${summary.pendingProposals} ${summary.pendingProposals === 1 ? 'orçamento aguardando' : 'orçamentos aguardando'}`
              : `${summary.proposals} ${summary.proposals === 1 ? 'orçamento' : 'orçamentos'}`}</small></div>,
          <div className="proposal-identity"><strong>{money(summary.total)}</strong>
            <small>{[summary.receivable > 0 && `${money(summary.receivable)} a receber`,
              summary.lastActivity ? `Último contato ${displayDate(summary.lastActivity)}` : 'Sem pedidos'].filter(Boolean).join(' · ')}</small></div>,
          <div className="row">
            {summary.customer.phone && <a className="button small" target="_blank" rel="noopener noreferrer"
              href={whatsappLink(`Olá, ${summary.customer.name}!`, summary.customer.phone)}><MessageCircle aria-hidden="true" /> WhatsApp</a>}
            <Button size="small" onClick={() => setViewing(summary.customer.id)}>Abrir ficha</Button>
          </div>
        ]} />
    </section>
    {viewed && !editing && <CustomerDetail customer={viewed} data={data} busy={busy} links={links}
      onEdit={() => setEditing(viewed)} onClose={() => setViewing(null)} />}
    {editing && <CustomerForm key={editing === 'new' ? 'new' : editing.id} customer={editing === 'new' ? undefined : editing}
      data={data} busy={busy} reload={reload} onClose={() => setEditing(null)}
      onSave={customer => save(updateCustomer(data, customer), editing === 'new' ? 'Cliente cadastrado.' : 'Cliente atualizado.')} />}
  </>;
}

function CustomerForm({ customer, data, busy, reload, onSave, onClose }: {
  customer?: Customer; data: Data; busy: boolean; reload?: () => void;
  onSave: (customer: Customer) => Promise<boolean>; onClose: () => void;
}) {
  const [error, setError] = useState('');
  return <CatalogDialog title={customer ? 'Editar cliente' : 'Novo cliente'} onClose={onClose}>
    <form onSubmit={submitData(async values => {
      if (busy) return;
      const name = text(values, 'name').replace(/\s+/g, ' ');
      const phone = text(values, 'phone');
      const profile = text(values, 'instagram');
      const instagram = instagramUsername(profile);
      if (!name) return setError('Informe o nome do cliente.');
      if (data.customers.some(item => item.id !== customer?.id && customerKey(item.name) === customerKey(name))) {
        return setError('Já existe um cliente com esse nome.');
      }
      if (phone && !/^[0-9+()\s.-]*[0-9][0-9+()\s.-]*$/.test(phone)) return setError('Use apenas números no telefone.');
      if (profile && !instagram) return setError('Informe um @usuário válido ou o link do perfil no Instagram.');
      const next: Customer = {
        id: customer?.id ?? crypto.randomUUID(), name, phone: phone || undefined,
        email: text(values, 'email') || undefined, instagram, notes: text(values, 'notes') || undefined
      };
      setError('');
      if (await onSave(next)) onClose();
      else setError('Não foi possível salvar o cliente. Tente novamente.');
    })}>
      <Field label="Nome" name="name" maxLength={160} required defaultValue={customer?.name} />
      <div className="fields">
        <Field label="WhatsApp (com DDD)" name="phone" type="tel" inputMode="tel" maxLength={30} defaultValue={customer?.phone}
          placeholder="(11) 91234-5678" />
        <Field label="E-mail (opcional)" name="email" type="email" maxLength={160} defaultValue={customer?.email} />
      </div>
      <Field label="Instagram (opcional)" name="instagram" maxLength={512} defaultValue={customer?.instagram ? `@${customer.instagram}` : ''}
        placeholder="@usuario ou link do perfil" autoCapitalize="none" autoComplete="off" spellCheck={false} />
      <label className="publication-caption">Observações (opcional)
        <textarea name="notes" defaultValue={customer?.notes} maxLength={500} rows={3} />
      </label>
      {customer && <p>Ao mudar o nome, as encomendas e os orçamentos deste cliente passam a usar o novo nome.</p>}
      {reload ? <div className="row">
        <p role="alert">Os dados mudaram em outra aba. Recarregue antes de salvar.</p><Button onClick={reload}>Recarregar no formulário</Button>
      </div> : error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Salvar cliente</Submit>
    </form>
  </CatalogDialog>;
}

function CustomerDetail({ customer, data, busy, links, onEdit, onClose }: {
  customer: Customer; data: Data; busy: boolean; links: Links; onEdit: () => void; onClose: () => void;
}) {
  const day = today();
  const summary = customerSummaries(data, day).find(item => item.customer.id === customer.id);
  const key = customerKey(customer.name);
  const orders = data.orders.filter(order => order.customer && customerKey(order.customer) === key)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const proposals = data.proposals.filter(proposal => customerKey(proposal.customer) === key)
    .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn));
  // An approved quote is already on the list as its order: only the open ones are shown up front.
  const open = proposals.filter(proposal => proposalState(proposal, day) === 'open');
  const approved = proposals.filter(proposal => proposal.orderId);
  const declined = proposals.filter(proposal => proposalState(proposal, day) === 'declined');
  return <CatalogDialog title={customer.name} onClose={onClose}>
    <div className="row record-links">
      {customer.phone && <a className="button small" target="_blank" rel="noopener noreferrer"
        href={whatsappLink(`Olá, ${customer.name}!`, customer.phone)}><MessageCircle aria-hidden="true" /> WhatsApp</a>}
      <Button size="small" disabled={busy} onClick={() => { onClose(); links.newOrder({ customer: customer.name }); }}>
        <Plus aria-hidden="true" /> Nova encomenda</Button>
      <Button size="small" disabled={busy} onClick={onEdit}><Pencil aria-hidden="true" /> Editar dados</Button>
    </div>
    <dl>
      <div><dt>WhatsApp</dt><dd>{customer.phone ?? '—'}</dd></div>
      <div><dt>E-mail</dt><dd>{customer.email ?? '—'}</dd></div>
      {customer.instagram && <div><dt>Instagram</dt><dd>
        <a className="link-button" href={`https://www.instagram.com/${customer.instagram}/`} target="_blank" rel="noopener noreferrer">
          @{customer.instagram}</a>
      </dd></div>}
      <div><dt>Total em encomendas</dt><dd>{money(summary?.total ?? 0)}</dd></div>
      {summary && summary.total > 0 && <div><dt>Recebido</dt><dd>{money(summary.paid)}</dd></div>}
      {summary && summary.receivable > 0 && <div><dt>A receber</dt><dd>{money(summary.receivable)}</dd></div>}
    </dl>
    {customer.notes && <p>{customer.notes}</p>}
    <h3 className="supply-history">Encomendas</h3>
    {orders.length ? <ul className="record-list">{orders.map(order => <li key={order.id}>
      <button type="button" onClick={() => links.openOrder(order.id)}>
        <ClipboardList aria-hidden="true" />
        <span><strong>{order.name}</strong><small>{order.units} un. · {orderStageNames[order.status]}
          {order.dueDate ? ` · prazo ${displayDate(order.dueDate)}` : ''}</small></span>
        <strong>{money(order.total)}</strong>
      </button>
    </li>)}</ul> : <p className="empty">Nenhuma encomenda deste cliente.</p>}
    <h3 className="supply-history">Orçamentos em aberto</h3>
    {open.length ? <ProposalRows proposals={open} day={day} links={links} onClose={onClose} />
      : <p className="empty">{proposals.length ? 'Nenhum orçamento aguardando resposta.' : 'Nenhum orçamento deste cliente.'}</p>}
    {approved.length > 0 && <details className="customer-approved">
      <summary>{approved.length === 1 ? '1 orçamento aprovado (já está em Encomendas)'
        : `${approved.length} orçamentos aprovados (já estão em Encomendas)`}</summary>
      <ProposalRows proposals={approved} day={day} links={links} onClose={onClose} />
    </details>}
    {declined.length > 0 && <details className="customer-approved">
      <summary>{declined.length === 1 ? '1 orçamento não aprovado' : `${declined.length} orçamentos não aprovados`}</summary>
      <ProposalRows proposals={declined} day={day} links={links} onClose={onClose} />
    </details>}
  </CatalogDialog>;
}

function ProposalRows({ proposals, day, links, onClose }: { proposals: Proposal[]; day: string; links: Links; onClose: () => void }) {
  return <ul className="record-list">{proposals.map(proposal => <li key={proposal.id}>
    <button type="button" onClick={() => { onClose(); links.openProposal(proposal.id); }}>
      <FileText aria-hidden="true" />
      <span><strong>{proposal.name}</strong><small>{proposalNumber(proposal)} · {proposalStatus(proposal, day)}</small></span>
      <strong>{money(proposalTotal(proposal))}</strong>
    </button>
  </li>)}</ul>;
}
