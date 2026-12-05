'use client';

import { useMemo, useState } from 'react';
import { MessageCircle, Plus, Search } from 'lucide-react';
import { customerKey, customerSummaries, updateCustomer, whatsappLink } from '../customers';
import type { Customer, Data } from '../data';
import { displayDate, money, searchKey, text } from '../format';
import type { Save } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';
import { Field, Submit, submitData } from './ui/form';

export function CustomerOptions({ id, data }: { id: string; data: Data }) {
  return <datalist id={id}>{data.customers.map(customer => <option key={customer.id} value={customer.name} />)}</datalist>;
}

export function Customers({ data, busy, save, reload }: { data: Data; busy: boolean; save: Save; reload?: () => void }) {
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const search = searchKey(query.trim());
  const summaries = useMemo(() => customerSummaries(data)
    .filter(({ customer }) => searchKey(`${customer.name} ${customer.phone ?? ''} ${customer.email ?? ''}`).includes(search))
    .sort((a, b) => b.spent - a.spent || a.customer.name.localeCompare(b.customer.name, 'pt-BR')), [data, search]);

  return <>
    <PageTitle title="Clientes" description="Contatos e histórico de pedidos. Os nomes usados em encomendas e orçamentos entram aqui automaticamente.">
      <Button variant="primary" disabled={busy} onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Novo cliente</Button>
    </PageTitle>
    <section className="panel proposal-list" aria-label="Cadastro de clientes">
      {data.customers.length > 0 && <div className="catalog-search proposal-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Buscar cliente" placeholder="Buscar por nome, telefone ou e-mail…" value={query}
          onChange={event => setQuery(event.target.value)} />
      </div>}
      <Table cardsOnMobile columns={['Cliente', 'Pedidos', 'Total comprado', 'Ações']}
        items={summaries.map(summary => ({ ...summary, id: summary.customer.id }))} filter={search}
        empty={data.customers.length ? 'Nenhum cliente encontrado.' : 'Cadastre um cliente ou crie uma encomenda com o nome do cliente.'}
        cells={summary => [
          <div className="proposal-identity"><strong>{summary.customer.name}</strong>
            <small>{[summary.customer.phone, summary.customer.email].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}</small>
            {summary.recurring && <Tag neutral>Recorrente</Tag>}</div>,
          <div className="proposal-identity"><strong>{summary.orders} {summary.orders === 1 ? 'encomenda' : 'encomendas'}</strong>
            <small>{summary.open ? `${summary.open} em aberto · ` : ''}{summary.pendingProposals
              ? `${summary.pendingProposals} ${summary.pendingProposals === 1 ? 'orçamento aguardando' : 'orçamentos aguardando'}`
              : `${summary.proposals} ${summary.proposals === 1 ? 'orçamento' : 'orçamentos'}`}</small></div>,
          <div className="proposal-identity"><strong>{money(summary.spent)}</strong>
            <small>{summary.lastActivity ? `Último contato ${displayDate(summary.lastActivity)}` : 'Sem pedidos'}</small></div>,
          <div className="row">
            {summary.customer.phone && <a className="button small" target="_blank" rel="noopener noreferrer"
              href={whatsappLink(`Olá, ${summary.customer.name}!`, summary.customer.phone)}><MessageCircle aria-hidden="true" /> WhatsApp</a>}
            <Button size="small" disabled={busy} onClick={() => setEditing(summary.customer)}>Editar</Button>
          </div>
        ]} />
    </section>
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
      if (!name) return setError('Informe o nome do cliente.');
      if (data.customers.some(item => item.id !== customer?.id && customerKey(item.name) === customerKey(name))) {
        return setError('Já existe um cliente com esse nome.');
      }
      if (phone && !/^[0-9+()\s.-]*[0-9][0-9+()\s.-]*$/.test(phone)) return setError('Use apenas números no telefone.');
      const next: Customer = {
        id: customer?.id ?? crypto.randomUUID(), name, phone: phone || undefined,
        email: text(values, 'email') || undefined, notes: text(values, 'notes') || undefined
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
