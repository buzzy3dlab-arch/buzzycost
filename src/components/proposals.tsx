'use client';

import { useMemo, useState } from 'react';
import { Calculator, FileText, Search } from 'lucide-react';
import type { Proposal } from '../data';
import { displayDate, money, searchKey, today } from '../format';
import { PROPOSAL_DECLINE_DAYS, proposalFollowUp, proposalNumber, proposalState, proposalStatus, proposalTotal, type ProposalState } from '../proposals';
import { Button } from './ui/button';
import { PageTitle, Table, Tag } from './ui/display';

export function Proposals({ proposals, onOpen, onCalculate }: {
  proposals: Proposal[]; onOpen: (id: string) => void; onCalculate: () => void;
}) {
  const [query, setQuery] = useState('');
  const [onlyFollowUp, setOnlyFollowUp] = useState(false);
  const search = searchKey(query.trim());
  const day = today();
  const followUps = proposals.filter(item => proposalFollowUp(item, day)).length;
  const counts = { open: 0, approved: 0, declined: 0 };
  for (const item of proposals) counts[proposalState(item, day)]++;
  // Waiting quotes up front; approved ones are already orders and old unanswered ones only add noise.
  const [chosen, setChosen] = useState<ProposalState | 'all'>('open');
  const shown = chosen !== 'all' && !counts[chosen] ? 'all' : chosen;
  const results = useMemo(() => [...proposals].reverse().filter(item => (shown === 'all' || proposalState(item, day) === shown) &&
    (!onlyFollowUp || proposalFollowUp(item, day)) &&
    searchKey(`${item.name} ${item.customer} ${proposalNumber(item)}`).includes(search)), [proposals, search, onlyFollowUp, day, shown]);
  return <>
    <PageTitle title="Orçamentos">
      <Button variant="primary" onClick={onCalculate}><Calculator aria-hidden="true" /> Ir para a Calculadora</Button>
    </PageTitle>
    <section className="panel proposal-list" aria-label="Orçamentos profissionais">
      {proposals.length > 0 && <div className="catalog-search proposal-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Buscar orçamento" placeholder="Buscar por cliente, peça ou número…" value={query}
          onChange={event => setQuery(event.target.value)} />
      </div>}
      {proposals.length > 0 && <div className="type-filter proposal-filter" role="group" aria-label="Mostrar orçamentos">
        {([['open', 'Em aberto'], ['approved', 'Aprovados'], ['declined', 'Não aprovados'], ['all', 'Todos']] as [ProposalState | 'all', string][])
          .filter(([id]) => id === 'all' || counts[id as ProposalState] > 0)
          .map(([id, label]) => <button key={id} type="button" aria-pressed={shown === id} onClick={() => setChosen(id)}>
            {label} ({id === 'all' ? proposals.length : counts[id as ProposalState]})</button>)}
      </div>}
      {shown === 'declined' && <p>Orçamentos sem resposta {PROPOSAL_DECLINE_DAYS} dias depois da validade. Se o cliente voltar, abra e use
        Registrar aprovação (ou crie um orçamento novo com o preço atual).</p>}
      {followUps > 0 && shown !== 'approved' && shown !== 'declined' && <label className="check">
        <input type="checkbox" checked={onlyFollowUp} onChange={event => setOnlyFollowUp(event.target.checked)} />
        Mostrar só os que precisam de retorno ({followUps})
      </label>}
      <Table cardsOnMobile columns={['Proposta', 'Total', 'Situação', 'Ações']} items={results} filter={search + onlyFollowUp}
        empty={proposals.length ? 'Nenhum orçamento encontrado.' : 'Calcule o preço de uma peça e use Gerar orçamento.'}
        cells={proposal => [
          <div className="proposal-identity"><strong>{proposal.name}</strong><small>{proposal.customer} · {proposalNumber(proposal)}</small></div>,
          <strong>{money(proposalTotal(proposal))}</strong>,
          <div className="proposal-identity"><Tag neutral={proposalState(proposal, day) !== 'open'}>{proposalStatus(proposal, day)}</Tag>
            <small>Validade {displayDate(proposal.validUntil)}</small>
            {proposalFollowUp(proposal, day) === 'expiring' && <small className="order-profit-notice">Vence em breve · lembre o cliente</small>}</div>,
          <Button size="small" aria-label={`Abrir orçamento ${proposalNumber(proposal)}`} onClick={() => onOpen(proposal.id)}>
            <FileText aria-hidden="true" /> Abrir orçamento
          </Button>
        ]} />
    </section>
  </>;
}
