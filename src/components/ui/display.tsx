import type { ReactNode } from 'react';

export function PageTitle({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="page-title"><div><h1 tabIndex={-1}>{title}</h1><p>{description}</p></div>{children}</div>;
}

export function Tag({ children, neutral = false }: { children: ReactNode; neutral?: boolean }) {
  return <span className={neutral ? 'tag neutral' : 'tag'}>{children}</span>;
}

export function Table({ columns, rows, empty }: {
  columns: string[]; rows: { id: string; cells: ReactNode[] }[]; empty: string;
}) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabela de registros">
    <table><thead><tr>{columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
