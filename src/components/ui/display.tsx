'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from './button';

export function PageTitle({ title, description, children, active = true, className = '' }: {
  title: string; description?: string; children?: ReactNode; active?: boolean; className?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (active) heading.current?.focus({ preventScroll: true });
  }, [active, title]);
  return <div className={`page-title ${className}`}><div><h1 tabIndex={-1} ref={heading}>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>;
}

export function Tag({ children, neutral = false }: { children: ReactNode; neutral?: boolean }) {
  return <span className={neutral ? 'tag neutral' : 'tag'}>{children}</span>;
}

const pageSize = 25;

export function Table<T extends { id: string }>({ filter = '', ...props }: TableProps<T> & { filter?: string }) {
  return <TablePage key={filter} {...props} />;
}

type TableProps<T> = {
  columns: string[]; items: T[]; cells: (item: T) => ReactNode[]; empty: string; cardsOnMobile?: boolean;
  /** On mobile cards, show each column name above its value. */
  labeled?: boolean;
  onPageItems?: (items: T[]) => void;
};

function TablePage<T extends { id: string }>({ columns, items, cells, empty, cardsOnMobile, labeled, onPageItems }: TableProps<T>) {
  const [selected, setSelected] = useState(1);
  const pages = Math.ceil(items.length / pageSize);
  const page = Math.min(selected, Math.max(1, pages));
  const start = (page - 1) * pageSize;
  const pageItems = useMemo(() => items.slice(start, start + pageSize), [items, start]);
  useEffect(() => { onPageItems?.(pageItems); }, [onPageItems, pageItems]);
  if (!items.length) return <p className="empty">{empty}</p>;
  return <>
    <div className={cardsOnMobile ? `table-scroll table-cards${labeled ? ' table-labeled' : ''}` : 'table-scroll'}
      tabIndex={0} role="region" aria-label="Tabela de registros">
      <table role="table"><thead role="rowgroup"><tr role="row">{columns.map((column, index) =>
        <th scope="col" role="columnheader" key={index}>{column}</th>)}</tr></thead>
      <tbody role="rowgroup">{pageItems.map(item => <tr key={item.id} role="row">
        {cells(item).map((cell, index) => <td role="cell" key={index} data-label={labeled ? columns[index] : undefined}>{cell}</td>)}
      </tr>)}</tbody></table>
    </div>
    {pages > 1 && <div className="row table-pagination" aria-label="Paginação da tabela">
      <span aria-live="polite">{start + 1}–{Math.min(start + pageSize, items.length)} de {items.length}</span>
      <Button size="small" disabled={page === 1} onClick={() => setSelected(page - 1)}>Anterior</Button>
      <Button size="small" disabled={page === pages} onClick={() => setSelected(page + 1)}>Próxima</Button>
    </div>}
  </>;
}
