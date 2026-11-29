'use client';

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { monthlySales } from '../finance';
import { money } from '../format';

export default function SalesChart({ series }: { series: ReturnType<typeof monthlySales> }) {
  return <div className="chart" role="group" aria-label="Receita e lucro por mês em reais">
    <ResponsiveContainer width="100%" height={235}>
      <BarChart data={series} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="#363636" vertical={false} />
        <XAxis dataKey="month" tick={{ fill: '#ccc', fontSize: 12 }} />
        <YAxis tick={{ fill: '#ccc', fontSize: 12 }} width={58} tickFormatter={value => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(value)} />
        <Tooltip formatter={value => money(Number(value))} cursor={{ fill: '#ffffff15' }}
          contentStyle={{ background: '#222', border: '1px solid #444', borderRadius: 8 }} />
        <Legend />
        <Bar dataKey="revenue" name="Receita" fill="#ffd12f" radius={[4, 4, 0, 0]} />
        <Bar dataKey="profit" name="Lucro" fill="#9fb9ae" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  </div>;
}
