'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './button';

export function PageTitle({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [title]);
  return <div className="page-title"><div><h1 tabIndex={-1} ref={heading}>{title}</h1><p>{description}</p></div>{children}</div>;
}

export function Tag({ children, neutral = false }: { children: ReactNode; neutral?: boolean }) {
  return <span className={neutral ? 'tag neutral' : 'tag'}>{children}</span>;
}

const pageSize = 25;

export function Table<T extends { id: string }>({ columns, items, cells, empty, filter = '' }: {
  columns: string[]; items: T[]; cells: (item: T) => ReactNode[]; empty: string; filter?: string;
}) {
  return <TablePage key={filter} columns={columns} items={items} cells={cells} empty={empty} />;
}

function TablePage<T extends { id: string }>({ columns, items, cells, empty }: {
  columns: string[]; items: T[]; cells: (item: T) => ReactNode[]; empty: string;
}) {
  const [selected, setSelected] = useState(1);
  if (!items.length) return <p className="empty">{empty}</p>;
  const pages = Math.ceil(items.length / pageSize);
  const page = Math.min(selected, pages);
  const start = (page - 1) * pageSize;
  return <>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabela de registros">
      <table><thead><tr>{columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
      <tbody>{items.slice(start, start + pageSize).map(item => <tr key={item.id}>
        {cells(item).map((cell, index) => <td key={index}>{cell}</td>)}
      </tr>)}</tbody></table>
    </div>
    {pages > 1 && <div className="row table-pagination" aria-label="Paginação da tabela">
      <span aria-live="polite">{start + 1}–{Math.min(start + pageSize, items.length)} de {items.length}</span>
      <Button size="small" disabled={page === 1} onClick={() => setSelected(page - 1)}>Anterior</Button>
      <Button size="small" disabled={page === pages} onClick={() => setSelected(page + 1)}>Próxima</Button>
    </div>}
  </>;
}
